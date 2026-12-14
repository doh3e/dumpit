package com.dumpit.shop;

import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.dumpit.shop.ShopItem.Slot.*;
import static com.dumpit.shop.ShopItem.Tier.*;

// 카탈로그의 유일한 원본. 다른 곳에서 아이템 목록을 하드코딩하지 말 것.
// (추후 DB 카탈로그로 전환 시 이 클래스만 JPA 구현으로 교체한다)
@Service
public class ShopCatalog {

    private static final List<ShopItem> ITEMS = List.of(
        ShopItem.theme("bg.ocean",    BACKGROUND, "오션",     "깊은 바다빛을 바탕으로 한 차분한 화면이에요.",        200, COLOR),
        ShopItem.theme("bg.lavender", BACKGROUND, "라벤더",   "연한 보랏빛이 감도는 부드러운 화면이에요.",        200, COLOR),
        ShopItem.theme("bg.rose",     BACKGROUND, "로즈",     "차분한 장밋빛 톤으로 맞춘 화면이에요.",        200, COLOR),
        ShopItem.theme("bg.sprout",   BACKGROUND, "새싹 정원", "연두와 초록 톤의 정원 분위기 테마예요.",      600, CONCEPT),
        ShopItem.theme("bg.galaxy",   BACKGROUND, "은하수",   "짙은 남색 밤하늘에 별빛을 더한 테마예요.",      800, CONCEPT),
        ShopItem.theme("bg.wood",     BACKGROUND, "원목 서재", "따뜻한 나무 결과 서재 색감의 테마예요.", 600, CONCEPT),
        ShopItem.theme("bg.candy",    BACKGROUND, "캔디",     "밝은 파스텔 배색으로 꾸민 화면이에요.",   600, CONCEPT),
        ShopItem.theme("chrome.ocean",    CHROME, "오션",     "메뉴와 상단 바를 바다빛으로 바꿔요.",       150, COLOR),
        ShopItem.theme("chrome.lavender", CHROME, "라벤더",   "메뉴와 상단 바를 연보라빛으로 바꿔요.",       150, COLOR),
        ShopItem.theme("chrome.rose",     CHROME, "로즈",     "메뉴와 상단 바를 장밋빛으로 바꿔요.",       150, COLOR),
        ShopItem.theme("chrome.wood",     CHROME, "원목 서재", "메뉴에 원목 책상 색감을 입혀요.",      400, CONCEPT),
        ShopItem.theme("chrome.sprout",   CHROME, "새싹 정원", "메뉴에 연초록 새싹 배색을 입혀요.",        400, CONCEPT),
        ShopItem.theme("chrome.galaxy",   CHROME, "은하수",   "메뉴를 짙은 밤하늘 색으로 맞춰요.",      400, CONCEPT),
        ShopItem.theme("chrome.candy",    CHROME, "캔디",     "메뉴에 밝은 파스텔 색감을 입혀요.",       400, CONCEPT),
        ShopItem.theme("pomo.ocean",    POMODORO, "오션 타이머",   "바다빛 링으로 집중 시간을 표시해요.",         150, COLOR),
        ShopItem.theme("pomo.lavender", POMODORO, "라벤더 타이머", "은은한 보랏빛 링의 타이머예요.",         150, COLOR),
        ShopItem.theme("pomo.rose",     POMODORO, "로즈 타이머",   "장밋빛 링으로 흐름을 보여주는 타이머예요.",         150, COLOR),
        ShopItem.theme("pomo.candy",    POMODORO, "캔디 타이머",   "파스텔 배색으로 꾸민 타이머예요.",   400, CONCEPT),
        ShopItem.theme("pomo.sprout",   POMODORO, "새싹 타이머",   "초록빛 링이 채워지는 타이머예요.",     400, CONCEPT),
        ShopItem.theme("pomo.galaxy",   POMODORO, "은하수 타이머", "밤하늘 색감의 집중 링 타이머예요.",        400, CONCEPT),
        ShopItem.theme("pomo.wood",     POMODORO, "원목 타이머",   "원목 서재 톤으로 맞춘 타이머예요.",     400, CONCEPT),
        ShopItem.theme("planet.crimson", PLANET,  "진홍 행성",  "붉은 표면이 돋보이는 행성이에요.",        250, COLOR),
        ShopItem.theme("planet.ice",     PLANET,  "얼음 행성",  "푸른 얼음빛으로 빛나는 행성이에요.",        250, COLOR),
        ShopItem.theme("planet.ringed",  PLANET,  "고리 행성",  "둥근 고리를 두른 행성이에요.",      500, CONCEPT),
        ShopItem.theme("planet.moon",      PLANET, "달",       "크레이터가 새겨진 회색 달이에요.",        400, CONCEPT),
        ShopItem.theme("planet.ocean",     PLANET, "바다 행성", "푸른 물결로 덮인 행성이에요.",    450, CONCEPT),
        ShopItem.theme("planet.sprout",    PLANET, "식물 행성", "초록 잎이 자라는 행성이에요.",    450, CONCEPT),
        ShopItem.theme("planet.earth",     PLANET, "지구",      "바다와 대륙이 담긴 푸른 행성이에요.",       500, CONCEPT),
        ShopItem.theme("planet.jupiter",   PLANET, "목성",      "줄무늬와 대적점이 있는 거대 행성이에요.",  500, CONCEPT),
        ShopItem.theme("planet.blossom",   PLANET, "꽃 행성",   "분홍 꽃잎이 흩날리는 행성이에요.", 500, CONCEPT),
        ShopItem.theme("planet.candy",     PLANET, "사탕 행성", "소용돌이 무늬의 파스텔 행성이에요.",    500, CONCEPT),
        ShopItem.theme("planet.galaxy",    PLANET, "나선 은하", "별빛이 소용돌이치는 나선 은하예요.",        600, CONCEPT),
        ShopItem.theme("planet.whale",     PLANET, "우주 고래", "궤도를 천천히 지나는 우주 고래예요.",     1200, CONCEPT),
        ShopItem.theme("planet.sun",       PLANET, "태양",      "밝은 주황빛으로 빛나는 태양이에요.",       800, CONCEPT),
        ShopItem.theme("planet.blackhole", PLANET, "블랙홀",    "빛의 고리를 두른 어두운 블랙홀이에요.",     1000, CONCEPT),
        ShopItem.theme("celeb.shooting-star", CELEBRATION, "하트 축하", "오늘 할 일을 다 마치면 하트가 떠올라요.", 600, CONCEPT),
        ShopItem.theme("celeb.ufo",           CELEBRATION, "UFO",     "오늘 할 일을 다 마치면 UFO가 지나가요.",   600, CONCEPT),
        ShopItem.theme("celeb.golden-rocket", CELEBRATION, "황금 로켓", "오늘 할 일을 다 마치면 황금 로켓이 날아올라요.",       600, CONCEPT),
        ShopItem.theme("celeb.fireworks",     CELEBRATION, "불꽃놀이",    "밤하늘에 불꽃이 퍼지는 완료 연출이에요.",      1200, CONCEPT),
        ShopItem.theme("celeb.meteor-shower", CELEBRATION, "유성우",      "화면 위로 유성우가 흐르는 완료 연출이에요.",           1200, CONCEPT),
        ShopItem.theme("celeb.petal-wind",    CELEBRATION, "꽃잎 바람",   "꽃잎이 바람을 따라 흩날리는 연출이에요.",        1000, CONCEPT),
        ShopItem.theme("celeb.sprout-bloom",  CELEBRATION, "새싹 움트기", "화면 아래에서 새싹이 돋아나는 연출이에요.",      1000, CONCEPT),
        ShopItem.theme("celeb.candy-pop",     CELEBRATION, "캔디 폭죽",   "파스텔 사탕 조각이 퍼지는 완료 연출이에요.",        1000, CONCEPT),
        ShopItem.theme("celeb.bonfire",       CELEBRATION, "모닥불",      "잔잔한 모닥불이 켜지는 마무리 연출이에요.", 1000, CONCEPT),
        ShopItem.sticker("sticker.heart",     "하트",  "마음에 드는 항목에 붙여 표시해요.",  80),
        ShopItem.sticker("sticker.important", "중요",  "놓치지 말아야 할 항목에 붙여요.", 100),
        ShopItem.sticker("sticker.star",      "별",    "눈에 띄게 두고 싶은 항목에 붙여요.",       100),
        ShopItem.sticker("sticker.fire",      "불꽃",  "집중해서 처리할 항목에 붙여요.",   120),
        ShopItem.sticker("sticker.check",  "체크",       "마친 항목에 체크 표시를 남겨요.",    80),
        ShopItem.sticker("sticker.circle", "동그라미",   "잘 정리된 항목에 동그라미를 표시해요.",    80),
        ShopItem.sticker("sticker.cross",  "엑스",       "오늘은 넘길 항목에 표시해요.",  80),
        ShopItem.sticker("sticker.clover", "네잎클로버", "좋은 결과를 바라는 항목에 붙여요.",   150)
    );

    private static final Map<String, ShopItem> BY_CODE =
            ITEMS.stream().collect(Collectors.toUnmodifiableMap(ShopItem::code, Function.identity()));

    public List<ShopItem> getAll() { return ITEMS; }

    public Optional<ShopItem> findByCode(String code) {
        return Optional.ofNullable(code == null ? null : BY_CODE.get(code));
    }
}
