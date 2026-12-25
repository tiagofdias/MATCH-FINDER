# App Android

A app está em `android/` e é nativa (Kotlin e Jetpack Compose). Tem os seus próprios ecrãs, com o design do site, e não abre nenhuma página web. Lê os ficheiros que o site publica (`matches.json`, `news.json`, `newspapers.json`):

- **Jogos, notícias e capas novas** chegam à app sozinhos. A última lista fica guardada no telemóvel para quando não há internet.
- **Lembretes:** o telemóvel avisa dos jogos das equipas seguidas e de qualquer jogo com o aviso ligado, também com a app fechada. Podem chegar à hora do início ou 15 ou 30 minutos antes.
- **Os meus canais:** nos filtros, cada pessoa escolhe os canais pagos que tem e a app guarda a escolha. Um canal pago novo tem de ser acrescentado a `Channels` em `Words.kt`; até lá, conta como grátis.
- **Mudanças de design ou funções novas da app** precisam de um APK novo. A app avisa "Há uma nova versão da app", descarrega-a e o Android pede para confirmar (a partir da versão 2.4).

Android 8 ou mais recente. O site continua a poder ser instalado a partir do browser, também no iPhone (Safari → Partilhar → Adicionar ao ecrã principal).

## Instalar

`https://tiagofdias.github.io/MATCH-FINDER/match-finder.apk`. O ficheiro está em `frontend/public/` e é o próprio site que o entrega.

Na primeira vez, o Android pede para permitir instalar aplicações do browser. Se ainda tiver a app antiga (até à versão 1.2), desinstale-a antes: foi assinada com outra chave.

## Chave de assinatura (uma vez)

O Android só aceita atualizar uma app assinada com a mesma chave. A chave nunca fica no repositório. Quem a perder não consegue publicar atualizações, por isso guarde uma cópia fora do projeto.

Para o GitHub gerar os APK sozinho, criar em **Settings → Secrets and variables → Actions**:

- `ANDROID_KEYSTORE_BASE64`: o ficheiro da chave em texto (`base64 -w0 match-finder-release.jks`)
- `ANDROID_KEYSTORE_PASSWORD` e `ANDROID_KEY_PASSWORD`: a palavra-passe da chave
- `ANDROID_KEY_ALIAS`: `matchfinder`

## Publicar uma versão nova

1. Subir `versionCode` e `versionName` em `android/app/build.gradle.kts`.
2. Gerar o APK com a chave de assinatura (`./gradlew assembleRelease`) e copiá-lo para `frontend/public/match-finder.apk`.
3. Pôr os mesmos valores em `frontend/public/app-version.json`, também no `?v=` do `apkUrl`, para ninguém receber uma cópia antiga.
4. Enviar tudo junto para o `main`. O site publica o ficheiro e a app avisa.

## Trabalhar na app

Precisa de Java 17 e do Android SDK 35.

- `npm run app:test` testa os dados e abre todos os ecrãs num telemóvel simulado. Com `SHOTS=pasta` guarda imagens dos ecrãs; com `SITE_DATA=pasta` usa ficheiros reais do site.
- `npm run app:debug` gera um APK de teste.
- As traduções vêm do site: depois de mudar `COUNTRIES` ou `COMP_RULES` em `translate.js`, correr `npm run app:data`.
- `python3 android/phone-check.py app.apk pasta` instala o APK num telemóvel ou emulador ligado, abre todos os ecrãs e guarda imagens. O GitHub faz isto em cada pull request, e `android/update-check.py` atualiza lá uma versão antiga a partir da própria app.
