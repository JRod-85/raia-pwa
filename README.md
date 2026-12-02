# RAIA — Redação Assistida por Inteligência Artificial (PWA)

Aplicativo web instalável (PWA) para coleta estruturada de dados da Informação de Polícia Judiciária.
Funciona **offline** e guarda os casos **somente no dispositivo** (IndexedDB); nada é enviado a servidores.
Exporta o preenchimento completo em JSON (inclusive as abas de prompt).

## Usar
* **GitHub Pages:** *Settings → Pages → Deploy from a branch → `main` / `(root)`*. Abra o endereço no celular e instale
  (Android/Chrome: *Instalar app*; iPhone/Safari: *Compartilhar → Adicionar à Tela de Início*).
  Obs.: Pages em repositório privado exige plano pago; em repositório público é gratuito.
* **Local:** `python3 -m http.server 8765` nesta pasta e abra http://localhost:8765 (instalável em Chrome/Edge).

## Arquivos
`index.html`, `app.js` (interface), `core.js` (regras), `db.js` (armazenamento local), `sw.js` (offline),
`manifest.webmanifest`, `icons/`, `config.json` (esquema, listas, blocos jurídicos e prompts).

Ao alterar arquivos, aumente `VERSAO` em `sw.js` para renovar o cache nos aparelhos.
Código-fonte completo, testes e ferramentas de geração: repositório `Home-app`, pasta `raia/`.
