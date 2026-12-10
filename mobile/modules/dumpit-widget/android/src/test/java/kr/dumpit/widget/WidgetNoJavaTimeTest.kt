package kr.dumpit.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// minSdk 24에 core library desugaring이 없어 java.time(API 26+)은 API 24·25에서 죽는다
class WidgetNoJavaTimeTest {
    private val importLine = Regex("""^import\s+java\.time\b""")
    private val qualifiedUse = Regex("""java\.time\.[A-Z]""")

    /** 주석 줄과 줄 끝 주석은 넘기고 코드만 본다 */
    private fun usesJavaTime(line: String): Boolean {
        val trimmed = line.trim()
        if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return false
        val code = trimmed.substringBefore("//")
        return importLine.containsMatchIn(code) || qualifiedUse.containsMatchIn(code)
    }

    // 이 파일도 검사 대상이라 견본 문장에 패키지 이름을 그대로 적지 않는다
    private val pkg = "java" + ".time"

    @Test
    fun `검사기는 import와 전체 이름 사용을 잡고 주석은 넘긴다`() {
        assertTrue(usesJavaTime("import $pkg.LocalDate"))
        assertTrue(usesJavaTime("import $pkg.*"))
        assertTrue(usesJavaTime("    val now = $pkg.LocalDateTime.now()"))
        assertEquals(false, usesJavaTime("// $pkg.LocalDate는 쓰지 않는다"))
        assertEquals(false, usesJavaTime(" * $pkg.LocalDate 대신 WidgetDateTime"))
        assertEquals(false, usesJavaTime("val x = 1 // $pkg.LocalDate 대신"))
        assertEquals(false, usesJavaTime("import java.util.GregorianCalendar"))
    }

    @Test
    fun `위젯 모듈 Kotlin 소스는 java_time을 쓰지 않는다`() {
        val root = sequenceOf("", "../modules/dumpit-widget/android/", "modules/dumpit-widget/android/", "mobile/modules/dumpit-widget/android/")
            .first { File(it + "src/main/java/kr/dumpit/widget/WidgetDates.kt").isFile }
        val sources = listOf("src/main/java", "src/test/java")
            .flatMap { File(root + it).walkTopDown().filter { f -> f.isFile && f.extension == "kt" }.toList() }
        assertTrue(sources.any { it.name == "WidgetDates.kt" })
        assertTrue(sources.any { it.name == "WidgetNoJavaTimeTest.kt" })

        val hits = sources.flatMap { file ->
            file.readLines().withIndex().filter { (_, line) -> usesJavaTime(line) }.map { (i, line) -> "${file.name}:${i + 1}: ${line.trim()}" }
        }
        assertEquals(emptyList<String>(), hits)
    }
}
