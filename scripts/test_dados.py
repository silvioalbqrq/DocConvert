# -*- coding: utf-8 -*-
"""Regressao estrutural do DocConvert: sem CDN bloqueante, versao unica, arquivos locais.

Uso: python scripts/test_dados.py
"""
from __future__ import annotations

import json
import os
import re
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
falhas = []


def checar(cond, msg):
    if cond:
        print(f"  ok  {msg}")
    else:
        falhas.append(msg)
        print(f"  FALHA  {msg}")


def ler_rel(nome):
    with open(os.path.join(REPO, nome), encoding="utf-8") as fh:
        return fh.read()


def main() -> int:
    html = ler_rel("index.html")
    css = ler_rel("styles.css")
    app = ler_rel(os.path.join("assets", "app.js"))
    sw = ler_rel("sw.js")

    print("Sem dependencias externas bloqueantes")
    checar("cdnjs.cloudflare.com" not in html, "sem scripts do cdnjs no HTML")
    checar("unpkg.com" not in html and "unpkg.com" not in app, "sem fallback unpkg")
    checar("fonts.googleapis.com" not in html and "fonts.gstatic.com" not in html, "sem Google Fonts")
    checar("onclick=" not in html, "sem handlers onclick inline no HTML")
    checar("opt-pass" not in html and "opt-pass" not in app, "sem campo de senha inócuo (mesclar)")
    checar("opt-noprint" not in html and "opt-nocopy" not in html, "sem toggles de flags inócuos (mesclar)")
    checar("Mesclar / Otimizar" not in html and "Mesclar e otimizar" not in html, "aba rotulada apenas Mesclar PDFs")

    print("Arquivos locais das libs e fontes")
    for rel in (
        os.path.join("assets", "lib", "pdf-lib.min.js"),
        os.path.join("assets", "lib", "pdf.min.js"),
        os.path.join("assets", "lib", "pdf.worker.min.js"),
        os.path.join("assets", "fonts", "inter-latin.woff2"),
        os.path.join("assets", "fonts", "jetbrains-mono-latin.woff2"),
    ):
        checar(os.path.isfile(os.path.join(REPO, rel)) and os.path.getsize(os.path.join(REPO, rel)) > 1000,
               f"existe {rel}")

    print("Acessibilidade estrutural")
    checar("<progress" in html, "barras de progresso usam <progress> nativo")
    checar('id="anuncio"' in html and 'role="status"' in html, "regiao viva unica #anuncio")
    checar('aria-live="polite"' not in html, "logs/listas fora de aria-live (sem spam)")
    checar("color-scheme:dark" in css.replace(" ", "") or "color-scheme: dark" in css, "color-scheme declarado no CSS")
    checar("prefers-reduced-motion" in css, "prefers-reduced-motion respeitado")

    print("Versao dos assets")
    def grupo(padrao, texto):
        m = re.search(padrao, texto)
        return m.group(1) if m else None

    versoes = {
        "meta": grupo(r'<meta name="asset-v" content="([\w.-]+)"', html),
        "css": grupo(r"styles\.css\?v=([\w.-]+)", html),
        "app": grupo(r"assets/app\.js\?v=([\w.-]+)", html),
        "sw": grupo(r'const VERSION = "([\w.-]+)"', sw),
    }
    valores = set(versoes.values())
    checar(all(valores) and len(valores) == 1 and None not in valores,
           f"versao unica nos assets ({versoes})")
    checar(versoes["meta"] in app and "assets/lib/pdf-lib.min.js?v=" in app,
           "app.js carrega libs locais com a mesma versao")

    print("Manifest")
    manifest = json.loads(ler_rel("site.webmanifest"))
    checar(manifest.get("start_url") == "./" and manifest.get("scope") == "./",
           "start_url/scope relativos ao subcaminho")

    if falhas:
        print(f"\n{len(falhas)} falha(s).")
        return 1
    print("\nTudo certo.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
