package com.tiagofdias.matchfinder

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.max
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

const val FOOTBALL = "Futebol"

/** Sport (null for all), competition, which channels, and the search text. [mine] are the pay channels at home. */
data class Filter(val sport: String? = FOOTBALL, val competition: String? = null, val show: Show = Show.All, val mine: Set<String> = emptySet(), val query: String = "") {
    val extras get() = (if (competition != null) 1 else 0) + (if (show != Show.All) 1 else 0)
    private fun shown(m: Match) = show == Show.All || m.channels.any { Channels.canWatch(it, m, if (show == Show.Mine) mine else emptySet()) }
    fun keeps(m: Match, words: Words): Boolean {
        if (sport != null && m.sport != sport || competition != null && m.competition != competition || !shown(m)) return false
        if (query.isBlank()) return true
        val text = fold(listOf(m.home, m.away, words.team(m.home), words.team(m.away), m.competition.orEmpty(), words.competition(m.competition), m.channels.joinToString(" ")).joinToString(" "))
        return fold(query).split(" ").all { it in text }
    }
}

/** Football first, then by how many games or stories each sport has. */
fun sportsIn(all: List<String>): List<String> {
    val counts = all.groupingBy { it }.eachCount()
    return (counts.keys + FOOTBALL).sortedWith(compareBy({ it != FOOTBALL }, { -(counts[it] ?: 0) }, { it }))
}

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
@Composable
fun GamesScreen(model: AppModel, onOpen: (Match) -> Unit) {
    val words = LocalWords.current
    val zone = model.zone
    val today = model.now.atZone(zone).toLocalDate()
    var sport by rememberSaveable { mutableStateOf<String?>(FOOTBALL) }
    var competition by rememberSaveable { mutableStateOf<String?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    var searching by rememberSaveable { mutableStateOf(false) }
    var filtering by rememberSaveable { mutableStateOf(false) }
    val filter = Filter(sport, competition, model.choices.show, model.choices.channels, query)

    val guide = model.guide
    if (guide == null) return Loading(model.refreshing, words.say("Não foi possível carregar os jogos", "Could not load the games"), model::refresh)
    val byDay = remember(model.matches, filter, words) { model.matches.filter { filter.keeps(it, words) }.groupBy { it.day(zone) } }
    val lastDay = remember(model.matches) { model.matches.maxOfOrNull { it.day(zone) } ?: today }
    val days = List(maxOf(7, (ChronoUnit.DAYS.between(today, lastDay).toInt() / 7 + 1) * 7)) { today.plusDays(it.toLong()) }
    val pager = rememberPagerState { days.size }
    val scope = rememberCoroutineScope()

    Column(Modifier.fillMaxSize()) {
        DayStrip(days, today, days[pager.targetPage.coerceIn(days.indices)], byDay) { scope.launch { pager.animateScrollToPage(days.indexOf(it)) } }
        PullToRefreshBox(model.refreshing, model::refresh) {
            HorizontalPager(pager, Modifier.fillMaxSize(), verticalAlignment = Alignment.Top, key = { days.getOrNull(it)?.toString() ?: it }) { page ->
                val day = days.getOrNull(page) ?: return@HorizontalPager
                val games = byDay[day].orEmpty()
                val live = games.filter { it.isLive(model.now) }
                val later = games - live.toSet()
                LazyColumn(Modifier.fillMaxSize(), contentPadding = PagePadding) {
                    item {
                        PageTitle(words.weekday(day, today), "${words.date(day)}, ${words.games(games.size)}") {
                            IconAction(if (searching) R.drawable.ic_close else R.drawable.ic_search, if (searching) words.say("Fechar pesquisa", "Close search") else words.say("Pesquisar", "Search"),
                                { searching = !searching; query = "" })
                            FilterButton(filter) { filtering = true }
                        }
                    }
                    if (searching) item { SearchField(query, page == pager.currentPage, words.say("Equipa, competição ou canal", "Team, competition or channel")) { query = it } }
                    if (live.isNotEmpty()) {
                        item { SectionTitle(words.say("A dar agora", "On now"), color = Ink.live) }
                        games(live, model, filter.sport == null, onOpen)
                        if (later.isNotEmpty()) item { SectionTitle(words.say("A seguir", "Up next")) }
                    }
                    games(later, model, filter.sport == null, onOpen)
                    if (games.isEmpty()) item {
                        val next = days.firstOrNull { it > day && it in byDay }
                        val sportName = filter.sport?.let { words.sport(it).lowercase(words.locale) }
                        val filtered = query.isNotBlank() || filter.extras > 0
                        Nothing(
                            if (filtered) words.say("Nenhum jogo com estas escolhas neste dia.", "No games match your choices on this day.")
                            else if (day == today) words.say("Hoje já não há jogos${sportName?.let { " de $it" } ?: ""} na TV.", "No more ${sportName?.let { "$it " } ?: ""}games on TV today.")
                            else words.say("Não há jogos${sportName?.let { " de $it" } ?: ""} na TV neste dia.", "No ${sportName?.let { "$it " } ?: ""}games on TV on this day."),
                        ) {
                            if (next != null) Action(words.say("Ver jogos de ", "See games for ") + words.weekday(next, today).let { if (words.pt || next == today.plusDays(1)) it.lowercase(words.locale) else it },
                                { scope.launch { pager.animateScrollToPage(days.indexOf(next)) } }, strong = true)
                            if (filtered) Action(words.say("Limpar filtros", "Clear filters"), { query = ""; searching = false; competition = null; model.change(model.choices.copy(show = Show.All)) })
                            if (sport != null) Action(words.say("Ver todos os desportos", "See all sports"), { sport = null; competition = null })
                        }
                    }
                    item { Footnote(guide, games, zone) }
                }
            }
        }
    }
    if (filtering) FilterSheet(filter, model.matches, { filtering = false }) { sport = it.sport; competition = it.competition; if (it.show != filter.show || it.mine != filter.mine) model.change(model.choices.copy(show = it.show, channels = it.mine)) }
}

@Composable
private fun Footnote(guide: Guide, games: List<Match>, zone: ZoneId) {
    val words = LocalWords.current
    val green = if (games.any { m -> m.channels.any { Channels.isFree(it, m) } }) words.say("A verde, os canais grátis. ", "Free channels are green. ") else ""
    val about = green + if (games.any { it.broadcastTime }) words.say("Nos jogos com “Início na TV” ainda não há hora oficial: o jogo pode começar uns minutos depois. ", "Games marked “TV start” have no official time yet: they may kick off a few minutes later. ") else ""
    val updated = guide.updated?.let { words.say("Atualizado a ", "Updated ") + words.dateTime(it, zone) + "." }.orEmpty()
    Text(about + updated, Modifier.padding(top = 18.dp), color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
}

@Composable
private fun DayStrip(days: List<LocalDate>, today: LocalDate, chosen: LocalDate, games: Map<LocalDate, List<Match>>, onDay: (LocalDate) -> Unit) {
    val words = LocalWords.current
    BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        val state = rememberLazyListState()
        val width = max((maxWidth - 24.dp) / 7, if (bigText()) 64.dp else 48.dp)
        LaunchedEffect(chosen) { state.animateScrollToItem((days.indexOf(chosen) - 3).coerceAtLeast(0)) }
        LazyRow(state = state, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp)) {
            itemsIndexed(days) { _, day ->
                val on = day == chosen
                val count = games[day]?.size ?: 0
                val label = "${words.weekday(day, today)}, ${words.date(day)}, ${words.games(count)}"
                Column(
                    Modifier.width(width).padding(horizontal = 1.dp).clip(RoundedCornerShape(18.dp)).background(if (on) Ink.text else Color.Transparent)
                        .clickable { onDay(day) }.clearAndSetSemantics { contentDescription = label; selected = on; role = Role.Tab; onClick { onDay(day); true } }
                        .heightIn(min = 56.dp).padding(vertical = 6.dp),
                    Arrangement.Center, Alignment.CenterHorizontally,
                ) {
                    Text(words.weekday(day, today, short = true), color = if (on) Color.White else Ink.quiet, style = MaterialTheme.typography.labelMedium, maxLines = 1, softWrap = false)
                    Text("${day.dayOfMonth}", color = if (on) Color.White else if (count > 0) Ink.text else Ink.quiet, maxLines = 1,
                        style = MaterialTheme.typography.titleLarge.let { if (count > 0) it else it.copy(fontWeight = FontWeight.Medium) })
                }
            }
        }
    }
}

/** Games as one rounded block, a thin white line between them. */
fun LazyListScope.games(list: List<Match>, model: AppModel, showSport: Boolean, onOpen: (Match) -> Unit) = itemsIndexed(list, key = { _, m -> "game${m.id}" }) { i, m ->
    val top = if (i == 0) 26.dp else 0.dp
    val bottom = if (i == list.lastIndex) 26.dp else 0.dp
    Column(Modifier.padding(bottom = if (i == list.lastIndex) 0.dp else 2.dp).clip(RoundedCornerShape(top, top, bottom, bottom)).background(Ink.surface)) { MatchRow(m, model, showSport, onOpen) }
}

@Composable
private fun MatchRow(m: Match, model: AppModel, showSport: Boolean, onOpen: (Match) -> Unit) {
    val words = LocalWords.current
    val live = m.isLive(model.now)
    val time = words.time(m.start, model.zone)
    val channels = m.channels.sortedByDescending { Channels.isFree(it, m) }
    val label = "$time${if (m.broadcastTime) words.say(", início da transmissão", ", broadcast start") else ""}, ${words.team(m.home)} ${words.say("contra", "versus")} ${words.team(m.away)}, ${words.competition(m.competition)}, ${channels.joinToString { Channels.name(it) + if (Channels.isFree(it, m)) words.say(" (grátis)", " (free)") else "" }}"
    val teams = @Composable {
        for (team in listOf(m.home, m.away)) Text(words.team(team), color = if (model.choices.follows(team, m)) Ink.mine else Ink.text, style = MaterialTheme.typography.titleMedium)
        val detail = listOfNotNull(if (showSport) words.sport(m.sport) else null, words.competition(m.competition).takeIf { it != m.sport }, m.squad?.let(words::squad), if (m.women) words.say("Feminino", "Women") else null)
        Text(detail.distinct().joinToString(", "), color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
    }
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button) { onOpen(m) }.semantics(mergeDescendants = true) { contentDescription = label }
            .heightIn(min = 88.dp).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.widthIn(min = 64.dp).padding(end = 12.dp)) {
            Text(time, style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold), maxLines = 1)
            if (live) Text(words.say("Direto", "Live"), color = Ink.live, style = MaterialTheme.typography.labelMedium)
            if (m.broadcastTime) Text(words.say("Início\nna TV", "TV\nstart"), color = Ink.quiet, style = MaterialTheme.typography.labelMedium)
        }
        Column(Modifier.weight(1f)) {
            teams()
            if (bigText()) @OptIn(ExperimentalLayoutApi::class) FlowRow(Modifier.padding(top = 6.dp), Arrangement.spacedBy(6.dp), Arrangement.spacedBy(6.dp)) { channels.forEach { ChannelPill(it, Channels.isFree(it, m)) } }
        }
        if (!bigText()) Column(Modifier.padding(start = 10.dp).widthIn(max = 160.dp), Arrangement.spacedBy(6.dp), Alignment.End) { channels.forEach { ChannelPill(it, Channels.isFree(it, m)) } }
    }
}

@Composable
private fun ChannelPill(channel: String, free: Boolean) = Text(
    Channels.name(channel), Modifier.clip(RoundedCornerShape(50)).background(if (free) Ink.free else Color.White).padding(horizontal = 12.dp, vertical = 6.dp),
    color = if (free) Ink.freeText else Ink.text, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis,
)

@Composable
fun FilterButton(filter: Filter, onClick: () -> Unit) {
    val words = LocalWords.current
    val name = filter.sport?.let(words::sport) ?: words.say("Todos", "All sports")
    Row(
        Modifier.clip(RoundedCornerShape(50)).background(Ink.surface).clickable(role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = words.say("Filtros", "Filters") }.heightIn(min = 46.dp).widthIn(max = 150.dp).padding(horizontal = 14.dp),
        Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
    ) {
        Glyph(R.drawable.ic_filter, 18)
        Text(name, Modifier.weight(1f, fill = false), style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (filter.extras > 0) Text("${filter.extras}", Modifier.clip(RoundedCornerShape(50)).background(Ink.text).padding(horizontal = 7.dp, vertical = 1.dp), color = Color.White, style = MaterialTheme.typography.labelMedium)
    }
}

@Composable
fun SearchField(value: String, focus: Boolean, hint: String, onChange: (String) -> Unit) {
    val requester = remember { FocusRequester() }
    val manager = LocalFocusManager.current
    if (focus) LaunchedEffect(Unit) { runCatching { requester.requestFocus() } }
    TextField(
        value, onChange, Modifier.fillMaxWidth().padding(bottom = 14.dp).focusRequester(requester), singleLine = true,
        placeholder = { Text(hint, color = Ink.quiet, maxLines = 1, overflow = TextOverflow.Ellipsis) }, leadingIcon = { Glyph(R.drawable.ic_search, 20, Ink.quiet) },
        textStyle = MaterialTheme.typography.bodyMedium, shape = RoundedCornerShape(18.dp),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { manager.clearFocus() }),
        colors = TextFieldDefaults.colors(
            focusedContainerColor = Ink.surface, unfocusedContainerColor = Ink.surface, focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent, cursorColor = Ink.text,
        ),
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(onClose: () -> Unit, content: @Composable () -> Unit) {
    ModalBottomSheet(onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Color.White, shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 20.dp).navigationBarsPadding(), Arrangement.spacedBy(10.dp)) { content() }
    }
}

@Composable
fun Toggle(text: String, detail: String?, on: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).clickable(role = Role.Switch) { onChange(!on) }.heightIn(min = 56.dp).padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(text, style = MaterialTheme.typography.titleMedium)
            if (detail != null) Text(detail, color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
        }
        Switch(on, null, colors = SwitchDefaults.colors(checkedTrackColor = Ink.text, uncheckedTrackColor = Ink.surface, uncheckedBorderColor = Ink.quiet, uncheckedThumbColor = Ink.quiet))
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilterSheet(filter: Filter, matches: List<Match>, onClose: () -> Unit, onChange: (Filter) -> Unit) {
    val words = LocalWords.current
    val competitions = matches.filter { filter.sport == null || it.sport == filter.sport }.mapNotNull { it.competition }.groupingBy { it }.eachCount().entries.sortedByDescending { it.value }.map { it.key }
    Sheet(onClose) {
        SportChoices(filter.sport, sportsIn(matches.map { it.sport })) { onChange(filter.copy(sport = it, competition = null)) }
        if (competitions.size > 1) {
            SectionTitle(words.say("Competição", "Competition"))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Choice(words.say("Todas", "All"), filter.competition == null, { onChange(filter.copy(competition = null)) })
                competitions.forEach { c -> Choice(words.competition(c), filter.competition == c, { onChange(filter.copy(competition = c)) }) }
            }
        }
        SectionTitle(words.say("Canais", "Channels"))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((show, name) in listOf(Show.All to words.say("Todos", "All"), Show.Mine to words.say("Os meus canais", "My channels"), Show.Free to words.say("Só grátis", "Free only")))
                Choice(name, filter.show == show, { onChange(filter.copy(show = show)) })
        }
        if (filter.show == Show.Mine) {
            Text(words.say("Que canais pagos tem? Os jogos grátis aparecem sempre.", "Which pay channels do you have? Free games always show."), color = Ink.quiet, style = MaterialTheme.typography.bodyMedium)
            Channels.PAY.forEach { c -> Toggle(c, null, c in filter.mine) { on -> onChange(filter.copy(mine = if (on) filter.mine + c else filter.mine - c)) } }
        }
        Action(words.say("Ver jogos", "Show games"), onClose, Modifier.fillMaxWidth(), strong = true)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SportChoices(chosen: String?, sports: List<String>, onSport: (String?) -> Unit) {
    val words = LocalWords.current
    Text(words.say("Desporto", "Sport"), style = MaterialTheme.typography.titleLarge)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        sports.forEach { s -> Choice(words.sport(s), chosen == s, { onSport(s) }) }
        Choice(words.say("Todos", "All sports"), chosen == null, { onSport(null) })
    }
}

@Composable
fun Loading(busy: Boolean, failed: String, onRetry: () -> Unit) {
    val words = LocalWords.current
    Column(Modifier.fillMaxSize().padding(16.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        if (busy) CircularProgressIndicator(color = Ink.text, trackColor = Ink.sky)
        else Nothing(failed, words.say("Verifique a ligação à internet.", "Check your internet connection.")) { Action(words.say("Tentar outra vez", "Try again"), onRetry, strong = true) }
    }
}

/** Everything about one game: where to watch, following the teams, calendar, sharing, sources. */
@Composable
fun MatchSheet(m: Match, model: AppModel, onToggle: (String) -> Unit, onAlert: () -> Unit, onClose: () -> Unit) {
    val words = LocalWords.current
    val context = LocalContext.current
    val live = m.isLive(model.now)
    val day = m.day(model.zone)
    val whenText = "${words.time(m.start, model.zone)}, ${day.dayOfWeek.getDisplayName(java.time.format.TextStyle.FULL_STANDALONE, words.locale)}, ${words.date(day)}"
    Sheet(onClose) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Ink.sky).padding(20.dp)) {
            Text(words.competition(m.competition), style = MaterialTheme.typography.titleSmall)
            Text(words.team(m.home), Modifier.padding(top = 6.dp), style = MaterialTheme.typography.headlineSmall)
            Text(words.team(m.away), style = MaterialTheme.typography.headlineSmall)
            Text(whenText, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodyMedium)
            Text(if (live) words.say("A decorrer agora", "In progress") else words.startsIn(m.start, model.now), color = if (live) Ink.live else Ink.text, style = MaterialTheme.typography.titleSmall)
        }
        if (m.broadcastTime) Text(words.say("A hora é a do início da transmissão; o jogo pode começar uns minutos depois.", "The time is when the broadcast starts; the game may start a few minutes later."), color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
        m.channels.sortedByDescending { Channels.isFree(it, m) }.forEach { c ->
            val url = Channels.url(c, m)
            val free = Channels.isFree(c, m)
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(if (free) Ink.free else if (url != null) Ink.text else Ink.surface)
                    .then(if (url != null) Modifier.clickable(role = Role.Button) { Links.watch(context, url, words) } else Modifier).heightIn(min = 56.dp).padding(horizontal = 18.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val ink = if (free) Ink.freeText else if (url != null) Color.White else Ink.text
                if (url != null) { Glyph(R.drawable.ic_play, 18, ink); Spacer(Modifier.width(10.dp)) }
                Text(if (url != null) words.say("Ver ${Channels.name(c)}", "Watch ${Channels.name(c)}") else Channels.name(c), Modifier.weight(1f), color = ink, style = MaterialTheme.typography.labelLarge)
                Text(if (c in m.freeChannels) words.say("Grátis com conta", "Free with account") else if (Channels.isFree(c)) words.say("Grátis", "Free") else words.say("Canal pago", "Pay channel"), color = ink, style = MaterialTheme.typography.bodySmall)
            }
        }
        for (c in m.freeChannels.filter { it.endsWith(" App") }) {
            val brand = c.removeSuffix(" App")
            Text(words.say("Na $brand, este jogo é grátis só na app e no site. Basta criar uma conta gratuita, sem subscrição.", "On $brand, this game is free only in the app and website. All you need is a free account, no subscription."), color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
        }
        if (m.start > model.now) {
            val before = model.choices.minutesBefore
            val whenAlert = if (before == 0) words.say("À hora do início", "When it starts") else words.say("$before minutos antes", "$before minutes before")
            Toggle(words.say("Avisar-me deste jogo", "Remind me of this game"), whenAlert, model.choices.reminds(m)) { onAlert() }
        }
        for (team in listOf(m.home, m.away)) {
            val on = model.choices.follows(team)
            val name = words.team(team)
            Action(if (on) words.say("A seguir $name", "Following $name") else words.say("Seguir $name", "Follow $name"), { onToggle(team) }, Modifier.fillMaxWidth(), if (on) R.drawable.ic_check else R.drawable.ic_star, centered = false)
        }
        if (!live) Action(words.say("Pôr no calendário", "Add to calendar"), { Links.calendar(context, m, words) }, Modifier.fillMaxWidth(), R.drawable.ic_calendar, centered = false)
        Action(words.say("Partilhar", "Share"), { Links.share(context, m, whenText, words) }, Modifier.fillMaxWidth(), R.drawable.ic_share, centered = false)
        val proof = m.fixtureUrl ?: m.sources.firstOrNull { it.first != "tv_guide" }?.second
        if (proof != null) Action(words.say("Confirmar na página do jogo", "Check on the game's page"), { Links.open(context, proof, words) }, Modifier.fillMaxWidth(), R.drawable.ic_external, centered = false)
    }
}
