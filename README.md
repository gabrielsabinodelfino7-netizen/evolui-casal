# Evolui Casal

Web App / PWA **Liquid Glass** privado de acompanhamento de **treino, calorias (kcal) e constância para casais** (Gabriel e Fernanda), otimizado para **iPhone (Safari PWA)**, hospedado no **GitHub Pages** com sincronização em tempo real no **Firebase Cloud Firestore (São Paulo — `southamerica-east1`)**.

## Privacidade & Segurança (Zero E-mail)
- **Bloqueado no Google:** `robots.txt` (`Disallow: /`) + meta tags `noindex, nofollow, noarchive, nosnippet`.
- **Chave Secreta fora do GitHub:** a chave de 16 caracteres nunca fica no código. O app deriva o ID da sala via `SHA-256` e o servidor do Google (`firestore.rules`) valida apenas o **duplo hash `SHA-256`**.
- **Autenticação anônima invisível:** sem e-mail e sem pop-up bloqueado no Safari do iPhone.
- **Trava de 2 aparelhos no servidor:** assim que Gabriel e Fernanda vinculam seus iPhones (`maleUid` e `femaleUid`), uma 3ª pessoa não consegue ler nem entrar na sala mesmo que descubra a chave.
- **Isolamento de edição no servidor:** o iPhone de Gabriel só grava em `profiles/male` e `days/male_*`; o iPhone de Fernanda só grava em `profiles/female` e `days/female_*`.

## Como instalar no iPhone (ordem importante!)
1. Abra o link do app **no Safari**.
2. **Antes de digitar a chave**, toque em **Compartilhar (`↑`) → Adicionar à Tela de Início → Adicionar**.
3. Abra o ícone **Evolui Casal** direto pela Tela de Início do iPhone.
4. Escolha o seu perfil (**Gabriel** ou **Fernanda**), cole a **Chave Secreta do Casal** e toque em **Entrar**. Só precisa fazer isso uma vez!

## Trocar de iPhone no futuro
Se algum dos dois trocar de aparelho ou limpar os dados do Safari, abra o [Firebase Console](https://console.firebase.google.com/project/evolui-casal-79cb-cb4cc/firestore), entre na coleção `couples`, limpe o campo `maleUid` (ou `femaleUid`) para `""` e remova o UID antigo de `memberUids`. Os históricos de treinos e refeições permanecem intactos; basta abrir o app no iPhone novo e informar a mesma Chave Secreta.
