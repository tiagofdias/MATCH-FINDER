package com.tiagofdias.matchfinder

import android.app.AlarmManager
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Instant
import java.time.LocalDate

fun game(id: Int, home: String, away: String, start: Instant, channel: String = "DAZN 1", sport: String = "Futebol", competition: String = "Premier League", extra: String = "") =
    """{"id":$id,"home_team":"$home","away_team":"$away","kickoff_time":"$start","time_basis":"broadcast","classification_verified":true,"channels":["$channel"],
       "competition":"$competition","sport":"$sport","gender":"Masculino","squad":null,"stream_url":null,"broadcast_urls":{}$extra}"""
fun guideJson(vararg games: String, updated: Instant = Instant.now()) =
    """{"last_update":"$updated","competition_translations":{"Taça de Portugal":"Portuguese Cup"},"groups":[{"date":"2026-12-26","matches":[${games.joinToString(",")}]}]}"""

@RunWith(RobolectricTestRunner::class)
@Config(application = android.app.Application::class)
class DataTest {
    private val at = Instant.parse("2026-12-26T14:50:00Z")
    private val data = WordData(ApplicationProvider.getApplicationContext())
    private val en = Words(false, data, mapOf("Taça de Portugal" to "Portuguese Cup"))
    private val pt = Words(true, data)

    @Test fun `games without a known sport or a trusted time are left out`() {
        val unsure = game(2, "A", "B", at).replace("\"classification_verified\":true", "\"classification_verified\":false")
        val noTime = game(3, "C", "D", at).replace("\"broadcast\"", "\"unknown\"")
        assertEquals(listOf(1), parseGuide(guideJson(game(1, "Fulham", "Everton", at), unsure, noTime)).matches.map { it.id })
    }

    @Test fun `the same game on two channels is one row`() {
        val games = parseGuide(guideJson(game(1, "FC Porto", "Sp. Braga", at, "SPORT TV 1"), game(2, "Porto", "SP Braga", at.plusSeconds(600), "RTP 1"), game(3, "Porto", "SP Braga", at.plusSeconds(600), "RTP 1", "Futsal"))).matches
        assertEquals(listOf(listOf("SPORT TV 1", "RTP 1"), listOf("RTP 1")), games.map { it.channels })
    }

    @Test fun `names are translated like on the website`() {
        assertEquals("Germany", en.team("Alemanha"))
        assertEquals("Alemanha", pt.team("Alemanha"))
        assertEquals("Benfica", en.team("Benfica"))
        assertEquals("Liga Portugal 2", en.competition("Liga Portugal 2"))
        assertEquals("NBA", en.competition("Basquetebol - NBA"))
        assertEquals("Portuguese Cup", en.competition("Taça de Portugal"))
        assertEquals("Women's Champions League", en.competition("Liga dos Campeões Feminina"))
        assertEquals("Domingo", pt.weekday(LocalDate.of(2026, 12, 27), LocalDate.of(2026, 12, 24)))
        assertEquals("Seg", pt.weekday(LocalDate.of(2026, 12, 28), LocalDate.of(2026, 12, 24), short = true))
        assertEquals("Wednesday", en.weekday(LocalDate.of(2026, 12, 30), LocalDate.of(2026, 12, 24)))
    }

    @Test fun `following a team ignores accents and keeps countries apart`() {
        val c = Choices().toggle("Vitória SC").toggle("Portugal")
        assertTrue(c.follows("vitoria sc"))
        assertEquals(setOf("Portugal"), c.nations)
        assertFalse(Choices().toggle("Sporting").follows("Sporting Braga"))
        assertEquals(Choices(), c.toggle("Vitória SC").toggle("Portugal"))
    }

    @Test fun `a club can be followed for only some of its teams`() {
        fun row(id: Int, sport: String = "Futebol", women: Boolean = false, squad: String? = null) = Match(id, "Benfica", "Sporting", at, listOf("BTV"), "Liga", sport, women, squad, false, null, emptyMap(), emptyList(), null)
        val football = row(1)
        val others = listOf(row(2, "Basquetebol"), row(3, women = true), row(4, squad = "Sub-19"))
        val all = Choices().toggle("Benfica")
        val senior = all.withScope("Benfica", Scope(setOf("Futebol"), women = false, youth = false))
        assertTrue((others + football).all(all::follows))
        assertTrue(senior.follows(football))
        assertTrue(others.none(senior::follows))
        assertTrue(others.all(senior.toggle("Sporting")::follows))
        assertEquals("Futebol, masculinas, seniores", pt.scope(senior.scope("Benfica")))
        fun story(title: String, sport: String = "Futebol") = Article("1", title, "", "https://x.pt", at, "X", sport, null, listOf("x"))
        assertTrue(senior.follows(story("Benfica vence")))
        assertTrue(listOf(story("Benfica vence", "Futsal"), story("Benfica: equipa feminina vence"), story("Sub-19 do Benfica empatam")).none(senior::follows))
        val store = ChoiceStore(ApplicationProvider.getApplicationContext())
        store.save(senior)
        assertEquals(senior.scopes, store.load().scopes)
        assertEquals(emptyMap<String, Scope>(), senior.toggle("Benfica").scopes)
    }

    @Test fun `channels know if they are free and where to watch`() {
        val m = parseGuide(guideJson(game(1, "A", "B", at))).matches[0]
        assertTrue(Channels.isFree("RTP 1")); assertTrue(Channels.isFree("SPORT TV+")); assertFalse(Channels.isFree("SPORT TV 1")); assertFalse(Channels.isFree("DAZN 2"))
        assertEquals("https://www.rtp.pt/play/direto/rtp1", Channels.url("RTP 1", m))
        assertNull(Channels.url("DAZN 1", m))
        assertEquals("https://youtu.be/x", Channels.url("LIVEMODETV", m.copy(streamUrl = "https://youtu.be/x")))
    }

    @Test fun `a pay broadcaster can show one game for free`() {
        val offer = ""","free_channels":{"DAZN App":{"account":true}}""".removePrefix("\"")
        val json = guideJson(game(1, "Fulham", "Everton", at, extra = offer), game(2, "Leeds", "Hull", at, "DAZN 2"))
            .replaceFirst("\"channels\":[\"DAZN 1\"]", "\"channels\":[\"DAZN 1\",\"DAZN App\"]")
            .replaceFirst("\"broadcast_urls\":{}", "\"broadcast_urls\":{\"DAZN App\":\"https://www.dazn.com/x\"}")
        val (free, paid) = parseGuide(json).matches
        assertTrue(Channels.isFree("DAZN App", free)); assertFalse(Channels.isFree("DAZN 1", free)); assertFalse(Channels.isFree("DAZN 2", paid))
        assertEquals("https://www.dazn.com/x", Channels.url("DAZN App", free)); assertNull(Channels.url("DAZN 1", free))
        assertEquals(listOf(1), parseGuide(json).matches.filter { Filter(show = Show.Free).keeps(it, pt) }.map { it.id })
    }

    @Test fun `my channels are the free ones and the chosen subscriptions`() {
        val games = parseGuide(guideJson(game(1, "A", "B", at, "SPORT TV 3"), game(2, "C", "D", at, "DAZN 2"), game(3, "E", "F", at, "RTP 1"), game(4, "G", "H", at, "Benfica TV"), game(5, "I", "J", at, "SPORT TV+"))).matches
        fun ids(filter: Filter) = games.filter { filter.keeps(it, pt) }.map { it.id }.sorted()
        assertEquals(listOf(1, 3, 5), ids(Filter(show = Show.Mine, mine = setOf("Sport TV"))))
        assertEquals(listOf(2, 3, 4, 5), ids(Filter(show = Show.Mine, mine = setOf("DAZN", "Benfica TV"))))
        assertEquals(listOf(3, 5), ids(Filter(show = Show.Mine)))
        assertEquals(listOf(3, 5), ids(Filter(show = Show.Free, mine = setOf("Sport TV"))))
        assertEquals(listOf(1, 2, 3, 4, 5), ids(Filter(mine = setOf("Sport TV"))))
    }

    @Test fun `one game's reminder can be switched on or off by hand`() {
        val games = parseGuide(guideJson(game(1, "Fulham", "Everton", at), game(2, "Leeds", "Hull", at))).matches
        val (fulham, leeds) = games
        val following = Choices().toggle("Fulham")
        assertEquals(listOf(true, false), games.map(following::reminds))
        val swapped = following.toggleAlert(fulham, games).toggleAlert(leeds, games)
        assertEquals(listOf(false, true), games.map(swapped::reminds))
        assertTrue(swapped.copy(reminders = false).reminds(leeds))
        assertEquals(following, swapped.toggleAlert(fulham, games).toggleAlert(leeds, games))
        assertEquals("a game no longer listed is forgotten", setOf(2), swapped.toggleAlert(leeds, listOf(leeds)).toggleAlert(leeds, listOf(leeds)).alerts.keys)
        val store = ChoiceStore(ApplicationProvider.getApplicationContext())
        val all = swapped.copy(show = Show.Mine, channels = setOf("DAZN"), minutesBefore = 30)
        store.save(all)
        assertEquals(all.copy(portuguese = store.load().portuguese), store.load())
    }

    @Test fun `a reminder comes early, once, and still comes when it is too late to be early`() {
        val app = ApplicationProvider.getApplicationContext<android.app.Application>()
        val alarms = shadowOf(app.getSystemService(AlarmManager::class.java))
        val games = parseGuide(guideJson(game(1, "Fulham", "Everton", at))).matches
        val choices = Choices(minutesBefore = 15).toggle("Fulham")
        fun sync(minutes: Long, list: List<Match> = games, c: Choices = choices) =
            Reminders.sync(app, list, c, pt, now = at.minusSeconds(minutes * 60)).run { alarms.scheduledAlarms.map { it.triggerAtMs } }
        val start = at.toEpochMilli()
        assertEquals(listOf(start - 15 * 60_000), sync(60))
        assertEquals(listOf(start), sync(5))
        assertEquals(listOf(start), sync(60, c = choices.copy(minutesBefore = 0)))
        sync(60)
        Reminders.show(app, shadowOf(alarms.scheduledAlarms.single().operation).savedIntent)
        val shown = shadowOf(app.getSystemService(android.app.NotificationManager::class.java)).allNotifications.single()
        assertTrue(shown.extras.getString("android.text")!!.startsWith("Começa às "))
        assertEquals(1, shadowOf(shown.contentIntent).savedIntent.getIntExtra(MainActivity.GAME, 0))
        assertEquals(emptyList<Long>(), sync(10))
        // Moved to a later hour: the new time gets its own reminder.
        assertEquals(listOf(start + 45 * 60_000), sync(10, games.map { it.copy(start = at.plusSeconds(3600)) }))
    }

    @Test fun `front pages repair a doubled address and use the known country`() {
        val json = """{"2026-12-23":[{"name":"Marca","slug":"marca","image":"https://a.it/m.webp","country":"ES","category":"desporto"}],
            "2026-12-24":[{"name":"A Bola","slug":"a-bola","image":"https://a.it/t.webp","original_image":"https://www.frontpages.comhttps://a.it/g.webp","country":"XX","category":"geral"}]}"""
        val days = parsePapers(json, data.catalog)
        assertEquals(listOf(LocalDate.of(2026, 12, 24), LocalDate.of(2026, 12, 23)), days.keys.toList())
        val bola = latestCovers(days).first()
        assertEquals("https://a.it/g.webp", bola.large); assertEquals("PT", bola.country); assertTrue(bola.sports)
    }

    @Test fun `Sporting news is not Sporting de Braga news`() {
        fun story(title: String) = Article("1", title, "", "https://x.pt", at, "X", FOOTBALL, null, listOf("x"))
        assertTrue(story("Sporting vence em Alvalade").isAbout(listOf("Sporting")))
        assertFalse(story("Sporting de Braga vence").isAbout(listOf("Sporting")))
    }
}
