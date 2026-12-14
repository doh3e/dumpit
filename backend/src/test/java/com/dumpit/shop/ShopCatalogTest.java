package com.dumpit.shop;

import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class ShopCatalogTest {

    private final ShopCatalog catalog = new ShopCatalog();

    @Test
    void 카탈로그는_52개_아이템을_가진다() {
        assertThat(catalog.getAll()).hasSize(52);
    }

    @Test
    void 코드는_전부_유일하다() {
        assertThat(catalog.getAll().stream().map(ShopItem::code).distinct()).hasSize(52);
    }

    @Test
    void 테마는_슬롯을_갖고_스티커는_슬롯이_없다() {
        assertThat(catalog.getAll()).allSatisfy(item -> {
            if (item.type() == ShopItem.ItemType.THEME) assertThat(item.slot()).isNotNull();
            else assertThat(item.slot()).isNull();
        });
    }

    @Test
    void findByCode는_존재하면_아이템_없으면_빈값() {
        assertThat(catalog.findByCode("bg.ocean")).isPresent();
        assertThat(catalog.findByCode("no.such")).isEmpty();
    }

    @Test
    void catalogHasNoStationItems() {
        assertThat(catalog.getAll()).noneSatisfy(item -> assertThat(item.code()).startsWith("station."));
    }

    @Test
    void 하트_축하는_기존_구매코드와_가격을_사용한다() {
        ShopItem hearts = catalog.findByCode("celeb.shooting-star").orElseThrow();
        assertThat(hearts.name()).isEqualTo("하트 축하");
        assertThat(hearts.description()).isEqualTo("오늘 할 일을 다 마치면 하트가 떠올라요.");
        assertThat(hearts.price()).isEqualTo(600);
    }

    @Test
    void 모든_아이템은_감탄사_없이_마침표로_끝난다() {
        assertThat(catalog.getAll()).allSatisfy(item -> {
            assertThat(item.name()).doesNotContain("!");
            assertThat(item.description()).doesNotContain("!").endsWith(".");
        });
        assertThat(catalog.findByCode("sticker.important").orElseThrow().name()).isEqualTo("중요");
    }
}
