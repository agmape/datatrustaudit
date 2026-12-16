# Deploy

O DataTrust Audit tem duas partes que rodam em lugares diferentes:

| Parte | Onde | Por quê |
|---|---|---|
| **Frontend** (`static/`, React/Vite) | **Vercel** | site estático, CDN, preview por branch |
| **Backend** (`main.py`, FastAPI + Playwright/Chromium) | **contêiner** (Render, Railway, Fly.io ou Cloud Run) | o scanner abre um Chromium real por auditoria (3 contextos, 30 a 120 s). Funções serverless da Vercel não comportam o Chromium do Playwright para Python (limite de tamanho) e derrubariam varreduras longas. |

## 1. Backend (contêiner)

Use o `Dockerfile` da raiz. Sugestão de recursos: 1 vCPU e 2 GB de RAM por varredura simultânea (`DATATRUST_MAX_CONCURRENT_SCANS`).

Variáveis de ambiente (veja `.env.example` e `AUTH_AND_ADMIN.md`):

```
DATABASE_URL=postgresql+psycopg://...          # Supabase/PostgreSQL (SQLite só para dev)
SUPABASE_URL=https://<projeto>.supabase.co
SUPABASE_JWT_SECRET=...                        # nunca em variável VITE_*
ADMIN_BOOTSTRAP_EMAILS=datatrustaudit@gmail.com
GOOGLE_API_KEY=...                             # opcional (assistente em modo LLM)
GEMINI_MODEL=gemini-3.1-flash-lite
DATATRUST_CORS_ORIGINS=https://datatrustaudit.vercel.app,https://seu-dominio.com.br
DATATRUST_TRUST_PROXY=1
DATATRUST_MAX_CONCURRENT_SCANS=2
KIWIFY_WEBHOOK_TOKEN=...                       # token do webhook na Kiwify (nunca em VITE_*)
KIWIFY_PRODUCT_PRO=...                         # ID do produto Pro na Kiwify
KIWIFY_PRODUCT_PREMIUM=...                     # ID do produto Premium na Kiwify
KIWIFY_CHECKOUT_PRO_URL=https://pay.kiwify.com.br/...
KIWIFY_CHECKOUT_PREMIUM_URL=https://pay.kiwify.com.br/...
```

Na Kiwify (Apps > Webhooks), crie um webhook para `https://<backend>/api/billing/kiwify/webhook` com os produtos
Pro e Premium e os eventos: compra aprovada, compra recusada, compra reembolsada, chargeback, assinatura
cancelada, assinatura atrasada e assinatura renovada. Copie o token para `KIWIFY_WEBHOOK_TOKEN`.

Confira em `https://<backend>/health`.

### Acesso do backend ao PostgreSQL

Em produção, use uma conta exclusiva `datatrust_runtime`, sem privilégios de administrador,
criação de bancos/esquemas/roles ou bypass de RLS. A senha fica apenas na variável
`DATABASE_URL` do servidor. Depois de criar essa conta, aplique `scripts/secure_postgres.sql`
como proprietário do banco: ele limita a conta às oito tabelas do DataTrust, habilita RLS
e remove o acesso direto de `anon` e `authenticated` a essas tabelas. Os dados passam pela API
FastAPI, que verifica o JWT e a propriedade de cada auditoria. Os registros existentes são preservados.

Aplique migrações futuras com a conta de manutenção antes de publicar o backend. Uma base já
atualizada inicia sem executar DDL, permitindo que a conta de execução permaneça sem permissão
para criar ou alterar tabelas. Projetos com chaves de assinatura ES256/RS256 usam o JWKS público;
`SUPABASE_JWT_SECRET` só é necessário para sessões antigas assinadas com HS256.

O botão Google só é exibido quando o provedor está habilitado no Supabase. O acesso por
e-mail e senha continua disponível; habilitar Google exige configurar suas credenciais OAuth.

Segurança: o host precisa bloquear saída para redes privadas/metadados de nuvem (ver *SSRF residual risk* em `ACCURACY_AND_LIMITATIONS.md`).

## 2. Frontend (Vercel)

1. Vercel → **Add New → Project** → importar `agmape/datatrustaudit`.
2. **Root Directory:** `static` (o `static/vercel.json` já define build, saída e rotas do SPA).
3. Variáveis de ambiente (Production e Preview):

```
VITE_API_URL=https://<url-do-backend>          # sem barra no final
VITE_SUPABASE_URL=https://<projeto>.supabase.co
VITE_SUPABASE_ANON_KEY=<chave anon pública>
```

4. Deploy. Depois, adicione a URL da Vercel em `DATATRUST_CORS_ORIGINS` no backend e em *Redirect URLs* no Supabase Auth (`https://<dominio>/auth/callback`).

## Desenvolvimento local

Igual ao `README.md`. Com `VITE_API_URL` vazio, o Vite usa o proxy `/api → :8000`.
