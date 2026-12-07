# Evolui Casal

Web App / PWA **Liquid Glass** colaborativo de acompanhamento de **treino, calorias (kcal) e constância para casais** (Gabriel e Fernanda) com foco em recomposição corporal, otimizado para **iPhone (Safari PWA)** e publicação gratuita no **GitHub Pages**.

## Principais Recursos
- **Visual Liquid Glass + Modo Dark/Claro:**
  - **Visão Geral do Casal:** azul claro tranquilo / azul noturno.
  - **Perfil Gabriel:** azul marcante / cobalto profundo.
  - **Perfil Fernanda:** lavanda leve / ametista noturna.
- **Pop-up inicial de perfil bloqueado:** cada aparelho escolhe **Gabriel** ou **Fernanda** na primeira abertura e só pode registrar/editar os próprios dados (o perfil do parceiro fica em modo *Somente leitura*).
- **Foguinho animado com cores evolutivas:** dias verdes seguidos (`1.0 pt`) evoluem cumulativamente: `3 dias` (Dourada) → `+4` dia `7` (Laranja) → `+5` dia `12` (Brasa viva) → `+6` dia `18` (Branca) → `+7` dia `25` (Azul) → `+8` dia `33` (Violeta) → `+9` dia `42` (Esmeralda) → `+10` dia `52+` (Lendária).
- **Menu `+` em Liquid Glass:** abre **Refeição** (com *Usar Refeição Livre* integrado) e **Treino** (com *Dia de Descanso* integrado).
- **Cálculo metabólico (Mifflin-St Jeor) + Heatmap de 18 semanas + Escudo de Constância** automático a cada 7 dias sem vermelho.
- **Otimizado para iPhone:** `apple-touch-icon` em PNG (180×180), `safe-area-inset` para Dynamic Island/notch e inputs `16px` sem zoom automático do Safari.

---

## 1. Publicar no GitHub Pages (Grátis com HTTPS)

O repositório já inclui o workflow automático [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) que publica a pasta `public/` sempre que você atualizar a branch `main`.

1. Crie um repositório no GitHub (ex: `evolui-casal`, **Público** no plano gratuito para usar GitHub Pages).
2. Envie todos os arquivos desta pasta para a branch `main` (pelo **GitHub Desktop** ou via *Add file → Upload files* no site do GitHub, mantendo a pasta `.github/workflows/deploy-pages.yml` e a pasta `public/`).
3. No repositório no GitHub, vá em **Settings → Pages**.
4. Em **Build and deployment → Source**, selecione **GitHub Actions**.
5. Aguarde ~1 minuto na aba **Actions** e acesse seu link:
   `https://<seu-usuario>.github.io/<nome-do-repositorio>/`

---

## 2. Instalar como App no iPhone (Gabriel e Fernanda)

1. Abra o link do GitHub Pages **no Safari** (o Chrome no iOS não cria o atalho PWA corretamente em versões antigas).
2. Toque no botão **Compartilhar** (quadrado com seta para cima).
3. Role e toque em **Adicionar à Tela de Início** → **Adicionar**.
4. Abra o ícone **Evolui Casal** na tela inicial do iPhone e escolha quem está usando aquele aparelho (**Gabriel** ou **Fernanda**).

---

## 3. Sincronização entre os 2 iPhones (Firebase opcional, grátis)

> **Nota:** o GitHub Pages hospeda o site/app, mas não guarda banco de dados entre dois celulares. Sem Firebase, cada iPhone salva apenas os próprios dados localmente. Para sincronizar em tempo real entre Gabriel e Fernanda:

1. Crie um projeto gratuito no [Firebase Console](https://console.firebase.google.com/).
2. Em **Authentication → Sign-in method**, ative **Anônimo** (recomendado no iPhone) e/ou **E-mail/Senha**.
   - Em **Authentication → Settings → Authorized domains**, adicione `<seu-usuario>.github.io` (sem `https://` e sem barra no final).
3. Em **Firestore Database**, crie o banco e cole as regras do arquivo `firestore.rules`.
4. Em **Configurações do Projeto → Seus apps → Web (`</>`)**, copie o objeto `firebaseConfig`.
5. Nos **dois iPhones**, toque em **Local · Nuvem** no topo do app, informe o **mesmo Código da Sala do Casal** (ex: `gabriel-fernanda-2026`), cole o `firebaseConfig`, salve e faça login.

---

## Rodar Localmente no Windows (opcional)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1
```

Abra `http://localhost:8080` no navegador.
