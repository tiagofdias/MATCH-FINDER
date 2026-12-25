package com.tiagofdias.matchfinder

import android.app.AlarmManager
import android.graphics.Bitmap
import androidx.compose.ui.test.SemanticsNodeInteractionsProvider
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.net.InetAddress
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/**
 * Opens the real app on a pretend phone and walks through it. With SHOTS=folder it also saves what each
 * screen looks like; with SITE_DATA=folder it uses those files instead of the few games below.
 */
@RunWith(RobolectricTestRunner::class)
@Config(application = android.app.Application::class, qualifiers = "pt-rPT-w412dp-h892dp-420dpi")
class PortugueseScreensTest : Screens() {
    @Test fun `games, filters and a game's details`() = open { phone ->
        val words = Words(true, WordData(app))
        shot("today")
        chooseDay(words); shot("games")
        phone.recreate() // Turning the phone keeps the chosen day.
        rule.onAllNodesWithText(words.date(dayAfter), substring = true).onFirst().assertIsDisplayed()
        rule.onNode(hasContentDescription("Filtros") and hasClickAction()).performClick(); shot("filter")
        rule.tap("Ver jogos")
        rule.waitForIdle()
        rule.onAllNodes(hasContentDescription("contra", substring = true) and hasClickAction()).onFirst().performClick()
        rule.onNodeWithText("Partilhar").performScrollTo().assertIsDisplayed(); shot("match")
    }

    @Test fun `my channels are kept, and a tapped reminder opens its game`() {
        val made = System.getProperty("site").isNullOrEmpty()
        fun rows(team: String) = rule.onAllNodes(hasContentDescription(team, substring = true) and hasClickAction()).fetchSemanticsNodes().size
        open {
            chooseDay(Words(true, WordData(app)))
            rule.onNode(hasContentDescription("Filtros") and hasClickAction()).performClick()
            rule.onNodeWithText("Os meus canais").performScrollTo().performClick()
            rule.onNodeWithText("Sport TV").performScrollTo().performClick(); shot("my-channels")
            rule.onNodeWithText("Ver jogos").performScrollTo().performClick(); rule.waitForIdle(); shot("my-games")
            if (made) assertEquals(listOf(0, 1, 1), listOf("Aston Villa", "Brighton", "Hull City").map(::rows))
        }
        assertEquals(Show.Mine to setOf("Sport TV"), ChoiceStore(app).load().run { show to channels })
        if (!made) return
        val intent = android.content.Intent(app, MainActivity::class.java).putExtra(MainActivity.GAME, 5)
        ActivityScenario.launch<MainActivity>(intent).use {
            rule.waitUntil(15000) { rule.onAllNodesWithText("Avisar-me deste jogo").fetchSemanticsNodes().isNotEmpty() }
            rule.onNodeWithText("Hull City").assertIsDisplayed()
            rule.onNodeWithText("Avisar-me deste jogo").performClick(); rule.waitForIdle(); shot("match-reminder")
            assertEquals(listOf(tomorrow.toEpochMilli()), shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms.map { a -> a.triggerAtMs })
        }
    }

    @Test fun `the other tabs`() = open {
        rule.tap("Notícias"); shot("news")
        rule.onAllNodes(hasText("O Jogo", substring = true) and hasClickAction()).onFirst().performClick(); shot("article")
        rule.onNodeWithContentDescription("Voltar").performClick(); rule.waitForIdle()
        rule.tap("Jornais"); shot("papers")
        rule.onAllNodes(hasText("A Bola") and hasClickAction()).onFirst().performClick(); shot("paper")
        rule.onNodeWithContentDescription("Voltar").performClick(); rule.waitForIdle()
        rule.onNodeWithContentDescription("Definições").performClick(); shot("settings")
    }

    @Test fun `a new version is downloaded and handed to Android`() {
        val site = MockWebServer()
        site.start(InetAddress.getByName("127.0.0.1"), 0)
        val address = "http://127.0.0.1:${site.port}/"
        var ready = false
        site.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.path.orEmpty()
                return when {
                    path.startsWith("/app-version.json") -> MockResponse().setBody("""{"versionCode":999,"apkUrl":"${address}new.apk"}""")
                    path == "/new.apk" && ready -> MockResponse().setBody(Buffer().write(ByteArray(100_000)))
                    else -> MockResponse().setResponseCode(404)
                }
            }
        }
        Files.source = address
        try {
            open {
                val installer = app.packageManager.packageInstaller
                fun shows(text: String) = rule.waitUntil(15000) { rule.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() }
                shows("Há uma nova versão"); shot("update")
                rule.tap("Atualizar")
                shows("Tente pelo browser"); shot("update-failed")
                assertEquals(0, installer.mySessions.size)
                rule.onNodeWithContentDescription("Mais tarde").performClick()
                ready = true
                rule.onNodeWithContentDescription("Definições").performClick(); shot("settings-update")
                rule.onNodeWithText("Atualizar a app").performScrollTo().performClick()
                rule.waitUntil(15000) { installer.mySessions.size == 1 }
                assertEquals(app.packageName, installer.mySessions.single().appPackageName)
            }
        } finally { site.shutdown() }
    }

    @Test fun `choosing a team lists its games and sets a reminder`() = open {
        rule.tap("Favoritos"); shot("favourites-empty")
        rule.tap("Escolher equipas"); shot("picker")
        rule.onAllNodes(hasText("Aston Villa") and hasClickAction()).onFirst().performScrollTo().performClick()
        rule.waitForIdle(); shot("picker-scope")
        rule.tap("Pronto"); rule.waitForIdle(); shot("favourites")
        rule.onAllNodes(hasContentDescription("Aston Villa", substring = true) and hasClickAction()).onFirst().assertIsDisplayed()
        val alarms = shadowOf(app.getSystemService(AlarmManager::class.java))
        if (System.getProperty("site").isNullOrEmpty()) assertEquals(listOf(tomorrow.toEpochMilli()), alarms.scheduledAlarms.map { it.triggerAtMs })
        // Only its futsal: the football game goes, and its reminder with it.
        rule.onAllNodes(hasText("Todas as equipas") and hasClickAction()).onFirst().performClick()
        rule.onAllNodes(hasText("Futsal") and hasClickAction()).onFirst().performScrollTo().performClick()
        rule.onAllNodes(hasText("Seniores") and hasClickAction()).onFirst().performScrollTo().performClick(); shot("scope")
        rule.onAllNodes(hasText("Pronto") and hasClickAction()).onFirst().performScrollTo().performClick(); rule.waitForIdle(); shot("favourites-scope")
        rule.onAllNodes(hasText("Futsal, seniores") and hasClickAction()).onFirst().assertIsDisplayed()
        if (System.getProperty("site").isNullOrEmpty()) assertEquals(emptyList<Long>(), alarms.scheduledAlarms.map { it.triggerAtMs })
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(application = android.app.Application::class)
class EnglishScreensTest : Screens() {
    @Test @Config(qualifiers = "en-rGB-w360dp-h740dp-xhdpi") fun `English on a small phone with very large text`() = open(Choices(portuguese = false, textScale = 1.3f)) {
        chooseDay(Words(false, WordData(app))); shot("en-large")
        rule.tap("News"); shot("en-large-news")
        rule.tap("Favourites"); shot("en-large-favourites")
    }

    @Test @Config(qualifiers = "en-rGB-w360dp-h740dp-xhdpi") fun `day names and channels are never cut on a narrow phone`() = nothingIsCut("en-narrow")

    @Test @Config(qualifiers = "en-rGB-w360dp-h740dp-xhdpi", fontScale = 1.2f) fun `nor with a larger text on the phone`() = nothingIsCut("en-narrow-larger")

    private fun nothingIsCut(name: String) = open(Choices(portuguese = false)) {
        val words = Words(false, WordData(app))
        chooseDay(words)
        // Today's place in the week decides which name shows, so go through all of them.
        for (n in 1L..6L) {
            val day = LocalDate.now().plusDays(n)
            rule.onNode(hasContentDescription(words.date(day), substring = true)).performClick(); rule.waitForIdle()
            val title = words.weekday(day, LocalDate.now())
            rule.onAllNodes(hasText(title) and isHeading()).onFirst().assertWhole(title)
        }
        chooseDay(words); rule.waitForIdle()
        if (System.getProperty("site").isNullOrEmpty()) for (channel in listOf("LivemodeTV", "RTP Desporto 2")) rule.onAllNodes(hasText(channel), useUnmergedTree = true).onFirst().assertWhole(channel)
        else rule.onAllNodes(hasScrollToNodeAction()).run { for (i in fetchSemanticsNodes().indices) if (fetchSemanticsNodes()[i].config.contains(SemanticsProperties.VerticalScrollAxisRange)) runCatching { get(i).performScrollToNode(hasContentDescription("LivemodeTV", substring = true)) } }
        shot(name)
    }

    private fun SemanticsNodeInteraction.assertWhole(text: String) {
        val results = mutableListOf<TextLayoutResult>()
        performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(results) }
        assertFalse("\"$text\" is cut", results.single().isLineEllipsized(0))
    }

    @Test @Config(qualifiers = "en-rGB-w1000dp-h700dp-xhdpi") fun `English on a tablet`() = open(Choices(portuguese = false)) { chooseDay(Words(false, WordData(app))); shot("en-tablet") }
}

abstract class Screens {
    @get:Rule val rule = createEmptyComposeRule()
    protected val app = ApplicationProvider.getApplicationContext<android.app.Application>()
    protected val tomorrow: Instant = LocalDate.now().plusDays(1).atTime(15, 0).toInstant(ZoneOffset.UTC)

    @Before fun data() {
        Files.source = "http://127.0.0.1:9/"
        androidx.work.testing.WorkManagerTestInitHelper.initializeTestWorkManager(app)
        val site = File(app.filesDir, "site").apply { mkdirs() }
        val real = System.getProperty("site").orEmpty()
        if (real.isNotEmpty()) File(real).listFiles()!!.filter { it.name in setOf("matches.json", "news.json", "newspapers.json") }.forEach { it.copyTo(File(site, it.name), true) }
        else {
            File(site, "matches.json").writeText(guideJson(
                game(1, "Aston Villa", "Leeds United", tomorrow), game(2, "Portugal", "Alemanha", tomorrow.plusSeconds(3600), "RTP 1", competition = "Taça de Portugal"),
                game(3, "Brighton & Hove Albion", "Wolverhampton Wanderers", tomorrow.plusSeconds(3600), "SPORT TV 1"), game(4, "Lakers", "Celtics", tomorrow, sport = "Basquetebol"),
                game(5, "Hull City", "Liverpool", tomorrow, "LivemodeTV"), game(6, "Kilmarnock", "Rangers", tomorrow, "RTP Desporto 2")))
            File(site, "news.json").writeText("""[{"id":"n1","title":"Aston Villa vence","link":"https://x.pt/1","snippet":"s","pubDate":"${Instant.now()}","source":"O Jogo","sport":"Futebol","image":null,"paragraphs":["Texto da notícia."]}]""")
            File(site, "newspapers.json").writeText("""{"${LocalDate.now()}":[{"name":"A Bola","slug":"a-bola","image":"https://a.it/t.webp","country":"PT","category":"desporto"}]}""")
        }
    }

    protected fun shot(name: String) {
        val folder = System.getProperty("shots").orEmpty()
        rule.waitForIdle()
        if (folder.isEmpty()) return
        val image = rule.runOnIdle {
            val windows = android.view.inspector.WindowInspector.getGlobalWindowViews()
            Bitmap.createBitmap(windows[0].width, windows[0].height, Bitmap.Config.ARGB_8888).also { image ->
                val canvas = android.graphics.Canvas(image)
                windows.forEachIndexed { i, view -> if (i > 0) canvas.drawColor(0x66000000); view.draw(canvas) }
            }
        }
        File(folder, "$name.png").outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
    protected fun SemanticsNodeInteractionsProvider.tap(text: String) = onAllNodesWithText(text, substring = true).onFirst().performClick()
    protected fun open(choices: Choices = Choices(), block: (ActivityScenario<MainActivity>) -> Unit) {
        ChoiceStore(app).save(choices)
        ActivityScenario.launch(MainActivity::class.java).use {
            rule.waitUntil(15000) { rule.onAllNodes(hasText("Match Finder")).fetchSemanticsNodes().isNotEmpty() && rule.onAllNodes(hasContentDescription(if (choices.portuguese) "Pesquisar" else "Search")).fetchSemanticsNodes().isNotEmpty() }
            block(it)
        }
    }
    protected val dayAfter get() = LocalDate.now().plusDays(if (System.getProperty("site").isNullOrEmpty()) 1 else 2)
    protected fun chooseDay(words: Words) = rule.onNode(hasContentDescription(words.date(dayAfter), substring = true)).performClick()
}
