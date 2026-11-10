# App Android: instalar uma vez, atualizar sozinha

A app abre o site publicado (`https://tiagofdias.github.io/MATCH-FINDER/`), em vez de levar uma cópia lá dentro. Por isso:

- **Mudanças no site (design, textos, funcionalidades, jogos, notícias):** chegam à app sozinhas, na próxima vez que é aberta, logo que o GitHub Pages publica. Não é preciso instalar nada.
- **Mudanças na própria app** (plugins nativos, ícone, permissões, `capacitor.config.json`): precisam de um APK novo. A app avisa com a faixa "Há uma nova versão da app · Atualizar", e o APK instala-se por cima, sem desinstalar.
- **Sem internet:** a app mostra "Sem ligação à internet" com o botão "Tentar outra vez".

## Configurar uma vez: a chave de assinatura

O Android só aceita atualizar uma app assinada com a mesma chave. A chave fica guardada no GitHub, nunca no repositório.

1. Criar a chave (num terminal, com Java instalado). Guarde a palavra-passe num sítio seguro: sem ela não é possível publicar atualizações.

   ```powershell
   keytool -genkeypair -v -keystore match-finder-release.jks -alias matchfinder -keyalg RSA -keysize 2048 -validity 10000
   ```

   Guarde também o ficheiro `match-finder-release.jks` fora do projeto (por exemplo, numa pen ou num gestor de palavras-passe). O `.gitignore` já impede que seja enviado por engano.

2. Converter a chave em texto, para a colar no GitHub:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("match-finder-release.jks")) | Set-Clipboard
   ```

3. No GitHub: **Settings → Secrets and variables → Actions → New repository secret**, e criar:
   - `ANDROID_KEYSTORE_BASE64`: o texto copiado no passo 2
   - `ANDROID_KEYSTORE_PASSWORD`: a palavra-passe da chave
   - `ANDROID_KEY_ALIAS`: `matchfinder`
   - `ANDROID_KEY_PASSWORD`: a mesma palavra-passe (o `keytool` usa a mesma por defeito)

4. Em **Actions → Build Android APK → Run workflow**, gerar o primeiro APK. Fica em **Releases** como `match-finder.apk`.

5. **Só desta vez:** a app instalada hoje foi assinada com outra chave (a de debug), por isso é preciso **desinstalá-la** e instalar o APK novo a partir de
   `https://github.com/tiagofdias/MATCH-FINDER/releases/latest/download/match-finder.apk`.
   A partir daqui, não é preciso voltar a desinstalar.

## Publicar uma versão nova da app (só para mudanças nativas)

1. Em `frontend/android/app/build.gradle`, subir `versionCode` (por exemplo 3 → 4) e `versionName`.
2. Em `frontend/public/app-version.json`, pôr o mesmo `versionCode`.
3. Enviar para o `main`. O workflow gera e publica o APK. Depois de o site ser publicado, a app instalada mostra a faixa "Atualizar".

Mudanças só no site não precisam de nenhum destes passos.
