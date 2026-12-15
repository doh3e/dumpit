package com.dumpit.service;

import com.dumpit.achievement.AchievementCatalog;
import com.dumpit.achievement.AchievementDefinition;
import com.dumpit.entity.*;
import com.dumpit.exception.BadRequestException;
import com.dumpit.exception.NotFoundException;
import com.dumpit.repository.*;
import com.dumpit.shop.ShopCatalog;
import com.dumpit.shop.ShopItem;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ShopService {

    private final ShopCatalog catalog;
    private final AchievementCatalog achievementCatalog;
    private final UserRepository userRepository;
    private final PurchaseRepository purchaseRepository;
    private final UserEquipmentRepository equipmentRepository;
    private final UserAchievementRepository userAchievementRepository;

    public record CatalogItem(String code, String type, String slot, String name, String description,
                              int price, String tier, boolean owned, boolean equipped) {}
    public record EarnedReward(String code, String name, String slot, String achievementTitle, boolean equipped) {}
    public record CatalogResponse(int coinBalance, List<CatalogItem> items, List<String> ownedStickers,
                                  List<EarnedReward> earnedRewards) {}
    public record PurchaseResult(int remainingCoins, boolean equipped) {}

    @Transactional(readOnly = true)
    public CatalogResponse getCatalog(String email) {
        User user = findUser(email);
        Set<String> ownedCodes = purchaseRepository.findByUser(user).stream()
                .map(UserPurchase::getItemCode)
                .collect(Collectors.toSet());
        Map<String, String> equipped = getEquipments(user); // slot명 → code
        Set<String> earnedRewards = userAchievementRepository.findByUserUserIdOrderByAchievedAtDesc(user.getUserId()).stream()
                .map(UserAchievement::getRewardItemCode)
                .collect(Collectors.toSet());

        List<CatalogItem> items = catalog.getAll().stream()
                .map(i -> new CatalogItem(
                        i.code(), i.type().name(),
                        i.slot() != null ? i.slot().name() : null,
                        i.name(), i.description(), i.price(), i.tier().name(),
                        ownedCodes.contains(i.code()),
                        i.slot() != null && i.code().equals(equipped.get(i.slot().name()))))
                .toList();

        List<String> ownedStickers = new ArrayList<>();
        for (ShopItem item : catalog.getAll()) {
            if (item.type() == ShopItem.ItemType.STICKER && ownedCodes.contains(item.code())) {
                ownedStickers.add(item.code());
            }
        }
        List<EarnedReward> rewards = new ArrayList<>();
        for (AchievementDefinition def : achievementCatalog.getAll()) {
            if (!earnedRewards.contains(def.rewardItemCode())) continue;
            String slot = def.rewardSlot().name();
            rewards.add(new EarnedReward(def.rewardItemCode(), def.rewardItemName(), slot, def.title(),
                    def.rewardItemCode().equals(equipped.get(slot))));
            if (def.rewardSlot() == AchievementDefinition.RewardSlot.STICKER) {
                ownedStickers.add(def.rewardItemCode());
            }
        }
        return new CatalogResponse(user.getCoinBalance(), items, List.copyOf(ownedStickers), List.copyOf(rewards));
    }

    @Transactional
    public PurchaseResult purchase(String email, String code) {
        User user = findUser(email);
        if (achievementCatalog.isExclusiveReward(code)) {
            throw new BadRequestException("업적 보상은 상점에서 구매할 수 없어요.");
        }
        ShopItem item = catalog.findByCode(code)
                .orElseThrow(() -> new BadRequestException("존재하지 않는 아이템입니다."));
        if (purchaseRepository.existsByUserAndItemCode(user, code)) {
            throw new BadRequestException("이미 보유한 아이템입니다.");
        }
        if (!user.spendCoins(item.price())) {
            throw new BadRequestException("코인이 부족합니다.");
        }
        userRepository.save(user);
        purchaseRepository.save(UserPurchase.of(user, code, item.price()));

        boolean equipped = false;
        if (item.type() == ShopItem.ItemType.THEME) {
            upsertEquipment(user, item.slot().name(), item.code());
            equipped = true;
        }
        return new PurchaseResult(user.getCoinBalance(), equipped);
    }

    @Transactional
    public void equip(String email, String code) {
        User user = findUser(email);
        Optional<ShopItem> shopItem = catalog.findByCode(code);
        if (shopItem.isPresent()) {
            ShopItem item = shopItem.get();
            if (item.type() != ShopItem.ItemType.THEME) {
                throw new BadRequestException("장착할 수 없는 아이템입니다.");
            }
            if (!purchaseRepository.existsByUserAndItemCode(user, code)) {
                throw new BadRequestException("보유하지 않은 아이템입니다.");
            }
            upsertEquipment(user, item.slot().name(), item.code());
            return;
        }

        Optional<AchievementDefinition> reward = achievementCatalog.findByRewardItemCode(code);
        if (reward.isPresent()) {
            if (reward.get().rewardSlot() != AchievementDefinition.RewardSlot.PLANET) {
                throw new BadRequestException("장착할 수 없는 아이템입니다.");
            }
            if (!userAchievementRepository.existsByUserUserIdAndRewardItemCode(user.getUserId(), code)) {
                throw new BadRequestException("보유하지 않은 아이템입니다.");
            }
            upsertEquipment(user, ShopItem.Slot.PLANET.name(), code);
            return;
        }

        throw new BadRequestException("존재하지 않는 아이템입니다.");
    }

    @Transactional
    public void unequip(String email, ShopItem.Slot slot) {
        User user = findUser(email);
        equipmentRepository.deleteByUserAndSlot(user, slot.name());
    }

    @Transactional(readOnly = true)
    public Map<String, String> getEquipments(User user) {
        return equipmentRepository.findByUser(user).stream()
                .collect(Collectors.toMap(UserEquipment::getSlot, UserEquipment::getItemCode));
    }

    @Transactional(readOnly = true)
    public void assertOwnsSticker(User user, String code) {
        Optional<ShopItem> shopItem = catalog.findByCode(code);
        if (shopItem.isPresent()) {
            if (shopItem.get().type() != ShopItem.ItemType.STICKER) {
                throw new BadRequestException("스티커가 아닌 아이템입니다.");
            }
            if (!purchaseRepository.existsByUserAndItemCode(user, code)) {
                throw new BadRequestException("보유하지 않은 스티커입니다.");
            }
            return;
        }

        Optional<AchievementDefinition> reward = achievementCatalog.findByRewardItemCode(code);
        if (reward.isPresent()) {
            if (reward.get().rewardSlot() != AchievementDefinition.RewardSlot.STICKER) {
                throw new BadRequestException("스티커가 아닌 아이템입니다.");
            }
            if (!userAchievementRepository.existsByUserUserIdAndRewardItemCode(user.getUserId(), code)) {
                throw new BadRequestException("보유하지 않은 스티커입니다.");
            }
            return;
        }

        throw new BadRequestException("존재하지 않는 스티커입니다.");
    }

    private void upsertEquipment(User user, String slot, String itemCode) {
        equipmentRepository.findByUserAndSlot(user, slot)
                .ifPresentOrElse(
                        e -> { e.changeItem(itemCode); equipmentRepository.save(e); },
                        () -> equipmentRepository.save(UserEquipment.of(user, slot, itemCode)));
    }

    private User findUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new NotFoundException("사용자를 찾을 수 없습니다."));
    }
}
