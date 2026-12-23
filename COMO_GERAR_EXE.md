# Como gerar o EXE do Firestorm Royale (rápido e simples)

1. No painel **GitHub** do AI Studio, clique em **Check sync status** e envie as alterações para `yukiyokoyama15-web/Firestorm-BattleGrounds`.
2. Abra `https://github.com/yukiyokoyama15-web/Firestorm-BattleGrounds/actions`.
3. Clique em **Build Windows EXE** (na esquerda) e depois em **Run workflow** (botão verde) — ou aguarde começar automaticamente após o envio.
4. Espere cerca de 2 a 3 minutos ficar verde (✅), abra a execução, desça até **Artifacts** e baixe **Firestorm-Royale-Windows-EXE**.

Dentro do `.zip` vão estar:
- **Portátil** (`Firestorm-Royale-*.exe`): só extrair e dar dois cliques para jogar.
- **Instalador** (`Firestorm-Royale-*-Setup.exe` / instalador NSIS): cria atalho na área de trabalho.

## Versão LITE compactada (~100–130 MB, mesmos recursos e qualidade)

1. Na mesma aba **Actions**, escolha **Build Windows EXE LITE (Compacto)** na esquerda.
2. Clique em **Run workflow** e espere ficar verde (✅).
3. Baixe **Firestorm-Royale-Windows-EXE-LITE** — vem o `Firestorm-Royale-Lite-*.exe` portátil com todas as skins, mapas, modos, áudios e códigos (`elgato`, `trailer`, `2015`, `25112015`), sem arquivos duplicados/sobrando e com compressão máxima LZMA.

> **Dica (Login Google/Firebase no EXE):** Se aparecer aviso de domínio não autorizado ao entrar com Google, abra o Firebase Console → **Authentication** → **Settings** → **Authorized domains** e adicione `127.0.0.1`.
