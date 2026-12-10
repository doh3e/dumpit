package kr.dumpit.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// minSdk 24에 core library desugaring이 없어 java.time(API 26+)은 API 24·25에서 죽는다
class WidgetNoJavaTimeTest {
    private val javaTime = Regex("""\bjava\.time\b""")

    /**
     * 주석·문자열·문자·`이름` 안쪽을 지우고 코드만 남긴다. 블록 주석(중첩 포함)과 원시 문자열은 줄을 넘는다.
     * 문자열 템플릿 안의 따옴표는 따로 다루지 않는다 — 짝이 맞아 코드 일부가 문자열로 잘못 지워질 수는 있어도 놓친 줄이 다음 줄로 번지지 않는다.
     */
    private fun codeLines(source: List<String>): List<String> {
        var blockDepth = 0
        var inRaw = false
        return source.map { line ->
            val code = StringBuilder()
            var inString = false
            var i = 0
            while (i < line.length) {
                val c = line[i]
                when {
                    blockDepth > 0 -> when {
                        line.startsWith("/*", i) -> { blockDepth++; i += 2 }
                        line.startsWith("*/", i) -> { blockDepth--; i += 2 }
                        else -> i++
                    }
                    inRaw -> if (line.startsWith("\"\"\"", i)) { inRaw = false; i += 3 } else i++
                    inString -> when (c) {
                        '\\' -> i += 2
                        '"' -> { inString = false; i++ }
                        else -> i++
                    }
                    line.startsWith("//", i) -> i = line.length
                    line.startsWith("/*", i) -> { blockDepth = 1; i += 2; code.append(' ') }
                    line.startsWith("\"\"\"", i) -> { inRaw = true; i += 3; code.append(' ') }
                    c == '"' -> { inString = true; i++; code.append(' ') }
                    c == '\'' || c == '`' -> {
                        i++
                        while (i < line.length && line[i] != c) i += if (line[i] == '\\') 2 else 1
                        i++
                        code.append(' ')
                    }
                    else -> { code.append(c); i++ }
                }
            }
            code.toString()
        }
    }

    private fun javaTimeLines(source: List<String>): List<Int> =
        codeLines(source).withIndex().filter { (_, code) -> javaTime.containsMatchIn(code) }.map { it.index + 1 }

    private fun uses(line: String) = javaTimeLines(listOf(line)).isNotEmpty()

    @Test
    fun `검사기는 코드 속 java_time을 모두 잡고 주석·문자열 안은 넘긴다`() {
        assertTrue(uses("import java.time.LocalDate"))
        assertTrue(uses("import java.time.*"))
        assertTrue(uses("    val now = java.time.LocalDateTime.now()"))
        assertTrue(uses("val f = java.time.format.DateTimeFormatter.ISO_DATE"))
        assertTrue(uses("val u = java.time.temporal.ChronoUnit.DAYS"))
        assertTrue(uses("/* 메모 */ val now = java.time.Instant.now()"))
        assertTrue(uses("val url = \"https://example.com\"; val d = java.time.LocalDate.now()"))
        assertTrue(uses("val q = '\"'; val d = java.time.LocalDate.now()"))
        assertTrue(uses("val s = \"a\\\"b\"; val d = java.time.LocalDate.now()"))

        assertEquals(false, uses("// java.time.LocalDate는 쓰지 않는다"))
        assertEquals(false, uses("val x = 1 // java.time.LocalDate 대신"))
        assertEquals(false, uses("val s = \"java.time.LocalDate\""))
        assertEquals(false, uses("fun `java.time 없이 센다`() {}"))
        assertEquals(false, uses("import java.util.GregorianCalendar"))
        assertEquals(false, uses("val javaTimeless = myjava.timer"))

        assertEquals(emptyList<Int>(), javaTimeLines(listOf("/**", " * java.time.LocalDate 대신 WidgetDateTime", " */")))
        assertEquals(listOf(3), javaTimeLines(listOf("/* 바깥 /* 안쪽 */", "java.time.LocalDate */", "val d = java.time.LocalDate.now()")))
        assertEquals(emptyList<Int>(), javaTimeLines(listOf("val r = \"\"\"", "java.time.LocalDate", "\"\"\"")))
        assertEquals(listOf(4), javaTimeLines(listOf("val r = \"\"\"", "java.time.LocalDate", "\"\"\"", "val d = java.time.LocalDate.now()")))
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
            val lines = file.readLines()
            javaTimeLines(lines).map { n -> "${file.name}:$n: ${lines[n - 1].trim()}" }
        }
        assertEquals(emptyList<String>(), hits)
    }
}
