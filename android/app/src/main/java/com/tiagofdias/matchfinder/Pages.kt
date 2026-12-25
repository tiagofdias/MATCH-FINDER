package com.tiagofdias.matchfinder

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import coil.compose.SubcomposeAsyncImage
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Pictures come from the newspapers. Until one arrives, or if it never does, [name] stands in its place. */
@Composable
private fun Picture(url: String?, name: String, modifier: Modifier, scale: ContentScale = ContentScale.Crop) {
    Box(modifier.background(Ink.sky), Alignment.Center) {
        Text(name, Modifier.padding(8.dp), style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis)
        AsyncImage(url, null, Modifier.fillMaxSize(), contentScale = scale)
    }
}

@Composable
private fun StoryRow(a: Article, now: Instant, showSport: Boolean, onOpen: (Article) -> Unit) {
    val words = LocalWords.current
    HorizontalDivider(color = Ink.line)
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { onOpen(a) }.padding(vertical = 14.dp), Arrangement.spacedBy(14.dp)) {
        Picture(a.image, a.source, Modifier.size(104.dp).clip(RoundedCornerShape(20.dp)))
        Column(Modifier.weight(1f), Arrangement.spacedBy(4.dp)) {
            Text(listOfNotNull(if (showSport) words.sport(a.sport) else null, a.source, words.ago(a.published, now)).joinToString(", "), color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
            Text(a.title, style = MaterialTheme.typography.titleMedium, maxLines = 5, overflow = TextOverflow.Ellipsis)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NewsScreen(model: AppModel, onOpen: (Article) -> Unit) {
    val words = LocalWords.current
    var sport by rememberSaveable { mutableStateOf<String?>(FOOTBALL) }
    var mine by rememberSaveable { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf("") }
    var searching by rememberSaveable { mutableStateOf(false) }
    var filtering by rememberSaveable { mutableStateOf(false) }
    val all = model.news ?: return Loading(model.refreshing, words.say("Não foi possível carregar as notícias", "Could not load the news"), model::refresh)
    val choices = model.choices
    val teams = choices.teams
    val list = remember(all, sport, mine, query, choices) {
        val q = fold(query)
        all.filter { (sport == null || it.sport == sport) && (!mine || choices.follows(it)) && (q.isEmpty() || fold("${it.title} ${it.snippet} ${it.source}").contains(q)) }
    }
    PullToRefreshBox(model.refreshing, model::refresh) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PagePadding) {
            item {
                PageTitle(words.say("Notícias", "News"), words.count(list.size, "notícia", "notícias", "story", "stories")) {
                    IconAction(if (searching) R.drawable.ic_close else R.drawable.ic_search, if (searching) words.say("Fechar pesquisa", "Close search") else words.say("Pesquisar", "Search"), { searching = !searching; query = "" })
                    FilterButton(Filter(sport, show = if (mine) Show.Mine else Show.All)) { filtering = true }
                }
            }
            if (searching) item { SearchField(query, true, words.say("Pesquisar notícias", "Search news")) { query = it } }
            if (list.isEmpty()) item { Nothing(words.say("Sem notícias para estas escolhas", "No stories for these choices")) { Action(words.say("Ver todas", "See all"), { sport = null; mine = false; query = ""; searching = false }, strong = true) } }
            itemsIndexed(list, key = { _, a -> a.id }) { i, a ->
                if (i > 0 || query.isNotBlank()) StoryRow(a, model.now, sport == null, onOpen)
                else Column(Modifier.clip(RoundedCornerShape(26.dp)).clickable(role = Role.Button) { onOpen(a) }.padding(bottom = 16.dp), Arrangement.spacedBy(6.dp)) {
                    Picture(a.image, a.source, Modifier.fillMaxWidth().aspectRatio(1.6f).clip(RoundedCornerShape(26.dp)))
                    Text(listOfNotNull(if (sport == null) words.sport(a.sport) else null, a.source, words.ago(a.published, model.now)).joinToString(", "), Modifier.padding(top = 6.dp), color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
                    Text(a.title, style = MaterialTheme.typography.headlineSmall)
                }
            }
        }
    }
    if (filtering) Sheet({ filtering = false }) {
        SportChoices(sport, sportsIn(all.map { it.sport })) { sport = it }
        if (teams.isNotEmpty()) Toggle(words.say("Só das minhas equipas", "Only my teams"), null, mine) { mine = it }
        Action(words.say("Ver notícias", "Show news"), { filtering = false }, Modifier.fillMaxWidth(), strong = true)
    }
}

@Composable
private fun PageBar(title: String, onBack: () -> Unit, actions: @Composable () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().statusBarsPadding().heightIn(min = 56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        IconAction(R.drawable.ic_back, LocalWords.current.say("Voltar", "Back"), onBack)
        Text(title, Modifier.weight(1f).padding(horizontal = 4.dp), style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        actions()
    }
}

/** The whole story as plain text: no adverts, no pop-ups. */
@Composable
fun ArticlePage(a: Article, now: Instant, zone: ZoneId, onBack: () -> Unit) {
    val words = LocalWords.current
    val context = LocalContext.current
    Column(Modifier.fillMaxSize()) {
        PageBar(a.source, onBack) { IconAction(R.drawable.ic_share, words.say("Partilhar", "Share"), { Links.share(context, "${a.title}\n${a.link}", words) }) }
        SelectionContainer {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 32.dp).navigationBarsPadding(), Arrangement.spacedBy(16.dp)) {
                if (a.image != null) Picture(a.image, a.source, Modifier.fillMaxWidth().aspectRatio(1.6f).clip(RoundedCornerShape(26.dp)))
                Text(a.title, style = MaterialTheme.typography.headlineSmall)
                Text("${words.dateTime(a.published, zone)} (${words.ago(a.published, now)})", color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
                a.paragraphs.forEach { Text(it, style = MaterialTheme.typography.bodyLarge) }
                Action(words.say("Ver no site original", "View on the original site"), { Links.open(context, a.link, words) }, icon = R.drawable.ic_external)
            }
        }
    }
}

private val COUNTRY_ORDER = listOf("PT", "ES", "IT", "FR", "UK", "BR", "DE", "AR", "US")

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun PapersScreen(model: AppModel, onOpen: (Paper) -> Unit) {
    val words = LocalWords.current
    var general by rememberSaveable { mutableStateOf(false) }
    var country by rememberSaveable { mutableStateOf("PT") }
    var day by rememberSaveable { mutableStateOf<String?>(null) }
    var choosing by rememberSaveable { mutableStateOf(false) }
    val days = model.papers ?: return Loading(model.refreshing, words.say("Não foi possível carregar as capas", "Could not load the covers"), model::refresh)
    val today = model.now.atZone(model.zone).toLocalDate()
    val order = compareBy<Paper>({ p -> COUNTRY_ORDER.indexOf(p.country).let { if (it < 0) 99 else it } }, { words.country(it.country) }, { fold(it.name) })
    val covers = remember(days, day, words) { (day?.let { days[LocalDate.parse(it)].orEmpty() } ?: latestCovers(days)).sortedWith(order) }
    val sports = covers.filter { it.sports }
    val others = covers.filterNot { it.sports }
    val countries = others.map { it.country }.distinct()
    val place = if (country in countries) country else countries.firstOrNull()
    val shown = if (general) others.filter { it.country == place } else sports
    PullToRefreshBox(model.refreshing, model::refresh) {
        LazyVerticalGrid(GridCells.Adaptive(150.dp), Modifier.fillMaxSize(), contentPadding = PagePadding, horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column {
                    PageTitle(words.say("Jornais", "Front pages"), day?.let { words.date(LocalDate.parse(it)) } ?: words.say("As capas mais recentes", "The latest covers")) {
                        Row(
                            Modifier.clip(RoundedCornerShape(50)).background(Ink.surface).clickable(role = Role.Button) { choosing = true }.heightIn(min = 46.dp).padding(horizontal = 16.dp),
                            Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
                        ) { Glyph(R.drawable.ic_calendar, 18); Text(words.say("Dia", "Day"), style = MaterialTheme.typography.labelLarge) }
                    }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Choice(words.say("Desportivos", "Sports"), !general, { general = false })
                        Choice(words.say("Generalistas", "General"), general, { general = true })
                    }
                }
            }
            if (general) item(span = { GridItemSpan(maxLineSpan) }) {
                androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) { items(countries) { c -> Choice(words.country(c), c == place, { country = c }) } }
            }
            if (shown.isEmpty()) item(span = { GridItemSpan(maxLineSpan) }) { Nothing(words.say("Sem capas neste dia", "No covers for this day")) }
            items(shown, key = { it.country + it.slug }) { p ->
                Column(Modifier.clip(RoundedCornerShape(16.dp, 16.dp, 4.dp, 4.dp)).clickable(role = Role.Button) { onOpen(p) }) {
                    Picture(p.image ?: p.large, p.name, Modifier.fillMaxWidth().aspectRatio(0.72f).clip(RoundedCornerShape(16.dp)))
                    Text(p.name, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(words.country(p.country) + ", " + words.weekday(p.date, today).lowercase(words.locale).let { if (words.pt) it else it.cap() }, color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
    if (choosing) Sheet({ choosing = false }) {
        Text(words.say("Que capas mostrar", "Which covers to show"), style = MaterialTheme.typography.titleLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Choice(words.say("Mais recentes", "Latest"), day == null, { day = null; choosing = false })
            days.keys.forEach { d -> Choice(if (d >= today.minusDays(1)) words.weekday(d, today) else words.date(d), day == d.toString(), { day = d.toString(); choosing = false }) }
        }
    }
}

/** One front page, full screen. Pinch or double-tap to zoom, drag to move. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun PaperPage(p: Paper, onBack: () -> Unit) {
    val words = LocalWords.current
    var zoom by remember { mutableFloatStateOf(1f) }
    var move by remember { mutableStateOf(Offset.Zero) }
    var box by remember { mutableStateOf(IntSize.Zero) }
    fun hold(o: Offset, z: Float) = Offset(o.x.coerceIn(-box.width * (z - 1) / 2, box.width * (z - 1) / 2), o.y.coerceIn(-box.height * (z - 1) / 2, box.height * (z - 1) / 2))
    val gesture = rememberTransformableState { by, pan, _ -> zoom = (zoom * by).coerceIn(1f, 6f); move = hold(move + pan * zoom, zoom) }
    Column(Modifier.fillMaxSize()) {
        PageBar(p.name, onBack)
        Box(
            Modifier.fillMaxSize().clipToBounds().onSizeChanged { box = it }.pointerInput(Unit) { detectTapGestures(onDoubleTap = { if (zoom > 1f) { zoom = 1f; move = Offset.Zero } else zoom = 2.5f }) }
                .transformable(gesture, canPan = { zoom > 1f }).navigationBarsPadding(),
            Alignment.Center,
        ) {
            val picture = Modifier.fillMaxSize().graphicsLayer { scaleX = zoom; scaleY = zoom; translationX = move.x; translationY = move.y }
            val label = words.say("Primeira página: ${p.name}", "Front page: ${p.name}")
            // The large picture first; the small one if the large one does not open.
            SubcomposeAsyncImage(
                p.large ?: p.image, label, picture, contentScale = ContentScale.Fit,
                loading = { Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = Ink.text, trackColor = Ink.sky) } },
                error = {
                    SubcomposeAsyncImage(p.image, label, Modifier.fillMaxSize(), contentScale = ContentScale.Fit,
                        error = { Box(Modifier.fillMaxSize().padding(16.dp), Alignment.Center) { Nothing(words.say("Não foi possível abrir esta capa", "Could not open this cover")) } })
                },
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun FavouritesScreen(model: AppModel, onToggle: (String) -> Unit, onMatch: (Match) -> Unit, onArticle: (Article) -> Unit) {
    val words = LocalWords.current
    var picking by rememberSaveable { mutableStateOf(false) }
    var choosing by rememberSaveable { mutableStateOf<String?>(null) }
    val choices = model.choices
    val teams = model.choices.teams.sortedBy(::fold)
    val byDay = model.followed.groupBy { it.day(model.zone) }
    val today = model.now.atZone(model.zone).toLocalDate()
    val stories = remember(model.news, choices) { if (teams.isEmpty()) emptyList() else model.news.orEmpty().filter(choices::follows).take(8) }
    PullToRefreshBox(model.refreshing, model::refresh) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PagePadding) {
            item { PageTitle(words.say("Favoritos", "Favourites"), if (teams.isEmpty()) null else words.games(model.followed.size)) }
            item {
                FlowRow(Modifier.padding(bottom = 6.dp), Arrangement.spacedBy(8.dp), Arrangement.spacedBy(8.dp)) {
                    teams.forEach { t ->
                        Row(
                            Modifier.clip(RoundedCornerShape(26.dp)).background(Ink.surface).clickable(role = Role.Button, onClickLabel = words.say("Escolher o que seguir", "Choose what to follow")) { choosing = t }.heightIn(min = 52.dp).padding(start = 18.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f, fill = false).padding(vertical = 6.dp)) {
                                Text(words.team(t), color = Ink.mine, style = MaterialTheme.typography.labelLarge)
                                Text(words.scope(choices.scope(t)), color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
                            }
                            Box(Modifier.size(48.dp).clip(RoundedCornerShape(50)).clickable(role = Role.Button) { onToggle(t) }, Alignment.Center) { Glyph(R.drawable.ic_close, 16, Ink.quiet, words.say("Deixar de seguir ${words.team(t)}", "Unfollow ${words.team(t)}")) }
                        }
                    }
                    if (teams.isNotEmpty()) Action(words.say("Mais equipas", "More teams"), { picking = true }, icon = R.drawable.ic_plus, strong = true)
                }
            }
            if (teams.isEmpty()) item {
                Nothing(words.say("Ainda não segue nenhuma equipa", "You do not follow any team yet"),
                    words.say("Os jogos das equipas que escolher aparecem aqui, e o telemóvel avisa-o.", "Games of the teams you choose appear here, and your phone reminds you.")) {
                    Action(words.say("Escolher equipas", "Choose teams"), { picking = true }, icon = R.drawable.ic_plus, strong = true)
                }
            } else if (byDay.isEmpty()) item { Nothing(words.say("As suas equipas não têm jogos na TV nos próximos dias", "Your teams have no games on TV in the coming days"), modifier = Modifier.padding(top = 10.dp)) }
            byDay.forEach { (day, list) ->
                item(key = "day$day") { SectionTitle(words.weekday(day, today) + ", " + words.date(day)) }
                games(list, model, true, onMatch)
            }
            if (stories.isNotEmpty()) {
                item { SectionTitle(words.say("Notícias das suas equipas", "News about your teams")) }
                items(stories, key = { it.id }) { StoryRow(it, model.now, true, onArticle) }
            }
        }
    }
    if (picking) TeamPicker(model, onToggle) { picking = false }
    choosing?.let { t ->
        Sheet({ choosing = null }) {
            Text(words.team(t), style = MaterialTheme.typography.headlineSmall)
            ScopeChoices(t, model)
            Action(words.say("Pronto", "Done"), { choosing = null }, Modifier.fillMaxWidth().padding(top = 8.dp), strong = true)
        }
    }
}

/** Which parts of a followed team to show: sports, men or women, seniors or youth. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ScopeChoices(team: String, model: AppModel) {
    val words = LocalWords.current
    val scope = model.choices.scope(team)
    val sports = Scope.sportsFor(team, model.guide?.matches.orEmpty(), scope)
    fun set(next: Scope) = model.change(model.choices.withScope(team, next))
    if (sports.isEmpty()) return Text(words.say("Esta equipa só tem uma modalidade.", "This team plays a single sport."), Modifier.padding(vertical = 8.dp), color = Ink.quiet, style = MaterialTheme.typography.bodyMedium)
    @Composable fun row(title: String, options: @Composable () -> Unit) {
        Text(title, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.titleMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { options() }
    }
    Column(Modifier.padding(bottom = 14.dp), Arrangement.spacedBy(8.dp)) {
        row(words.say("Modalidades", "Sports")) {
            Choice(words.say("Todas", "All"), scope.sports.isEmpty(), { set(scope.copy(sports = emptySet())) })
            sports.forEach { s -> Choice(words.sport(s), s in scope.sports, { set(scope.copy(sports = if (s in scope.sports) scope.sports - s else scope.sports + s)) }) }
        }
        row(words.say("Equipas", "Teams")) {
            Choice(words.say("Todas", "All"), scope.women == null, { set(scope.copy(women = null)) })
            Choice(words.say("Masculinas", "Men's"), scope.women == false, { set(scope.copy(women = false)) })
            Choice(words.say("Femininas", "Women's"), scope.women == true, { set(scope.copy(women = true)) })
        }
        row(words.say("Escalões", "Age groups")) {
            Choice(words.say("Todos", "All"), scope.youth == null, { set(scope.copy(youth = null)) })
            Choice(words.say("Seniores", "Senior"), scope.youth == false, { set(scope.copy(youth = false)) })
            Choice(words.say("Formação", "Youth"), scope.youth == true, { set(scope.copy(youth = true)) })
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TeamPicker(model: AppModel, onToggle: (String) -> Unit, onClose: () -> Unit) {
    val words = LocalWords.current
    var nations by rememberSaveable { mutableStateOf(false) }
    var added by rememberSaveable { mutableStateOf<String?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    val playing = remember(model.guide) { model.guide?.matches.orEmpty().flatMap { listOf(it.home, it.away) }.distinct() }
    val names = remember(playing, nations, model.choices, words) {
        val (countries, clubs) = (playing + model.choices.teams).partition(Nations::has)
        (if (nations) Nations.names + countries else clubs).distinctBy(::fold).sortedBy { fold(words.team(it)) }
    }
    val q = fold(query)
    val shown = if (q.isEmpty()) names else names.filter { fold(it).contains(q) || fold(words.team(it)).contains(q) }
    ModalBottomSheet(onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Color.White, shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)) {
        Column(Modifier.fillMaxHeight(0.9f).padding(horizontal = 20.dp)) {
            Text(words.say("Escolher equipas", "Choose teams"), style = MaterialTheme.typography.headlineSmall)
            Row(Modifier.padding(vertical = 12.dp), Arrangement.spacedBy(8.dp)) {
                Choice(words.say("Clubes", "Clubs"), !nations, { nations = false; query = "" })
                Choice(words.say("Seleções", "National teams"), nations, { nations = true; query = "" })
            }
            SearchField(query, false, if (nations) words.say("Procurar país", "Find a country") else words.say("Procurar clube", "Find a club")) { query = it }
            LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 12.dp)) {
                if (!nations && q.isNotEmpty() && names.none { fold(it) == q }) item {
                    Action(words.say("Seguir \"${query.trim()}\"", "Follow \"${query.trim()}\""), { onToggle(query.trim()); added = query.trim(); query = "" }, Modifier.fillMaxWidth(), R.drawable.ic_plus)
                }
                items(shown, key = { it }) { t ->
                    val on = model.choices.follows(t)
                    Row(Modifier.fillMaxWidth().clickable(role = Role.Checkbox) { onToggle(t); added = if (on) null else t }.heightIn(min = 56.dp).padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(words.team(t), Modifier.weight(1f), color = if (on) Ink.mine else Ink.text, style = MaterialTheme.typography.titleMedium)
                        Glyph(if (on) R.drawable.ic_check else R.drawable.ic_plus, 22, if (on) Ink.mine else Ink.quiet, if (on) words.say("A seguir", "Following") else words.say("Seguir", "Follow"))
                    }
                    if (on && added == t) ScopeChoices(t, model)
                    HorizontalDivider(color = Ink.line)
                }
            }
            Action(words.say("Pronto", "Done"), onClose, Modifier.fillMaxWidth().padding(vertical = 8.dp).navigationBarsPadding(), strong = true)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsSheet(model: AppModel, onClose: () -> Unit) {
    val words = LocalWords.current
    val c = model.choices
    Sheet(onClose) {
        Text(words.say("Definições", "Settings"), style = MaterialTheme.typography.headlineSmall)
        SectionTitle(words.say("Língua", "Language"))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Choice("Português", c.portuguese, { model.change(c.copy(portuguese = true)) })
            Choice("English", !c.portuguese, { model.change(c.copy(portuguese = false)) })
        }
        SectionTitle(words.say("Tamanho do texto", "Text size"))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((scale, name) in listOf(1f to words.say("Normal", "Normal"), 1.15f to words.say("Grande", "Large"), 1.3f to words.say("Muito grande", "Very large")))
                Choice(name, c.textScale == scale, { model.change(c.copy(textScale = scale)) })
        }
        SectionTitle(words.say("Lembretes", "Reminders"))
        Toggle(words.say("Jogos das suas equipas", "Games of your teams"), words.say("Para outro jogo, abra-o e ligue o aviso", "For any other game, open it and switch its reminder on"), c.reminders) { model.change(c.copy(reminders = it)) }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((minutes, name) in listOf(0 to words.say("À hora do início", "At the start"), 15 to words.say("15 min antes", "15 min before"), 30 to words.say("30 min antes", "30 min before")))
                Choice(name, c.minutesBefore == minutes, { model.change(c.copy(minutesBefore = minutes)) })
        }
        Text(words.say("Versão ", "Version ") + BuildConfig.VERSION_NAME, color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
        if (model.newest != null) Action(words.say("Atualizar a app", "Update the app"), { model.installUpdate(); onClose() }, Modifier.fillMaxWidth())
        Action(words.say("Pronto", "Done"), onClose, Modifier.fillMaxWidth(), strong = true)
    }
}
