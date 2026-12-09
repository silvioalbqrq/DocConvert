# DocConvert — PDF para Arquivamento & Compressor

Converte imagens em PDF para arquivamento, comprime PDFs e mescla documentos — **100% no navegador**, sem envio de arquivos, sem cadastro e sem telemetria.

> A compatibilidade PDF/A gerada segue boas práticas (sem JavaScript embutido, metadados XMP, sRGB), mas **não é uma certificação ISO 19005 validada**. Para exigência legal formal, valide no veraPDF ou Adobe Preflight. Da mesma forma, este app não gera PDF com criptografia real (limitação do pdf-lib).

## Uso online (GitHub Pages)

Acesse <https://silvioalbqrq.github.io/DocConvert/>.

## Uso local

```bash
python -m http.server 8000
# abrir http://localhost:8000
```

## Funcionalidades

- **Imagem → PDF** (JPG/PNG/WEBP/BMP/GIF): multi-página ou um PDF por imagem, perfis PDF/A-1b/2b/3b, página A4/Letter/A3/original, margens, qualidade JPEG e metadados XMP.
- **Compressão de PDF**: modo Equilibrado (preserva texto vetorial) ou Agressivo (rasteriza tudo), perfis Tela/eBook/Office/Impressão/personalizado, via PDF.js + canvas, 100% local.
- **Mesclar PDFs**: junta vários PDFs na ordem da lista (↑/↓), atualiza metadados ou mescla em um único arquivo com todas as páginas.
- Tabs acessíveis (setas/Home/End), progresso nativo `<progress>`, logs por operação e anúncios por uma única região `role="status"`.
- **Offline/PWA**: manifest + service worker (shell em cache; libs PDF entram em runtime). Tema escuro fixo declarado via `color-scheme: dark`.

## Estrutura

```
DocConvert/
├── index.html              # página (3 abas: imagens, compressão, mesclar)
├── styles.css              # visual (variáveis, sem frameworks)
├── sw.js                   # service worker (cache do shell)
├── site.webmanifest
├── assets/
│   ├── app.js              # lógica (conversão, compressão, mesclagem)
│   ├── lib/                # pdf-lib + pdf.js auto-hospedados (sob demanda)
│   └── fonts/              # Inter + JetBrains Mono (latin, OFL)
└── scripts/
    └── test_dados.py       # regressão estrutural + versão dos assets
```

As bibliotecas PDF são **auto-hospedadas e carregadas sob demanda** (só a aba em uso baixa a sua lib); o worker do PDF.js roda na mesma origem, fora da thread principal.

## Testes

```bash
node --check assets/app.js && node --check sw.js
python scripts/test_dados.py
# CI (.github/workflows/ci.yml): os dois comandos acima
```

## Versão de cache

A versão dos assets aparece em seis pontos: `<meta name="asset-v">` no `index.html`, URLs `?v=` de `styles.css` e `assets/app.js` no HTML, URLs das libs em `assets/app.js` (`assets/lib/*.js?v=`) e `VERSION` no `sw.js`. `python scripts/test_dados.py` falha se algum divergir. Ao publicar uma nova versão, atualize os pontos juntos.
