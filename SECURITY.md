# Segurança e privacidade do DataTrust Audit

Revisão de 19/12/2026. Este arquivo diz o que o app já fazia bem (conferido no código e nos testes), o que esta revisão corrigiu e o que ainda depende de decisão ou configuração do dono.

## O que já estava sólido (conferido)

* **Login**: o backend só aceita JWT do Supabase com assinatura, emissor, audiência, expiração e `role=authenticated` verificados; algoritmos fixos (ES256/RS256 via JWKS, HS256 só com segredo configurado). Papel e plano vêm do banco, nunca do token. `DEV_ADMIN_MODE` é ignorado.
* **Isolamento entre contas**: todas as rotas de histórico conferem o dono e respondem 404 para auditorias de outra pessoa.
* **SSRF**: URL validada (esquema, porta, credenciais, nomes internos), DNS conferido para IPs públicos, IP fixado no Chromium contra DNS rebinding e cada sub-requisição do navegador revalidada.
* **Dados coletados dos sites**: valores de cookies, armazenamento, query strings e corpos são mascarados antes de virar evidência (`datatrust/redaction.py`); o relatório nunca guarda o valor pessoal.
* **Pagamentos**: webhook da Kiwify só aceita assinatura HMAC válida (comparação em tempo constante), é idempotente e a página de "obrigado" nunca libera plano.
* **Exportações**: XLSX/CSV/PDF neutralizam fórmulas (`safeCell`) contra injeção em planilhas.
* **Banco**: o backend roda como `datatrust_runtime`, sem permissão de DDL.

## O que esta revisão corrigiu

| Problema | Risco | Correção |
|---|---|---|
| `/api/chat` aberto e sem limite, usando a chave paga do Gemini | Qualquer pessoa podia gastar a cota de IA | Limite por IP para visitantes, por conta para quem está logado, e um orçamento **global** de chamadas de IA para visitantes (não burlável trocando IP). Passado o orçamento, a resposta vem do modo sem IA em vez de erro. |
| `/api/explain` sem limite | Abuso de CPU | Limite por IP. |
| Sem limite de tamanho de requisição | Um corpo gigante podia esgotar memória | Corte em 6 MB (`DATATRUST_MAX_BODY_BYTES`), inclusive para corpo enviado sem `Content-Length`. |
| Sem cabeçalhos de segurança (API e site na Vercel) | Clickjacking, sniffing de tipo, vazamento de referência | `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS, COOP e CSP (API: `default-src 'none'`; site: `frame-ancestors`, `object-src`, `base-uri`, `upgrade-insecure-requests`). |
| Respostas com dados da conta podiam ficar em cache | Relatórios em cache compartilhado ou do navegador | `Cache-Control: no-store` em toda resposta autenticada da API. |
| Erro de validação devolvia o conteúdo enviado | Eco de dados do relatório ou pessoais | O erro agora só diz o campo e o motivo. |
| CORS não permitia `PUT` | O editor de planos do admin falhava no navegador em produção | `PUT` liberado no CORS. |
| Dependências do site com falhas conhecidas (3 críticas, 15 altas) | jsPDF, axios, form-data, dompurify, lodash e outras | `npm audit fix` e jsPDF 4.2.1. Restam 3 altas sem correção simples (abaixo). |
| Sem forma de o usuário exercer direitos da LGPD | LGPD art. 18 (acesso, portabilidade, eliminação) | Em Configurações: **Baixar meus dados (JSON)** (`GET /api/me/export`) e **Apagar todo o histórico** (`DELETE /api/audits`). O registro de uso do mês é mantido (só domínio e data) para o limite do plano continuar valendo. |

## Novas checagens de segurança de dados na auditoria

* `SITE_NOT_SERVED_OVER_HTTPS` (alta): a página termina de carregar em `http://`, sem redirecionar para `https://`.
* `TRACKING_OVER_INSECURE_HTTP` (alta): tags ou coletas de rastreamento enviadas por `http://`. A coleta leva identificadores em texto aberto e um script de tag baixado por http pode ser adulterado no caminho.

As duas são `OBSERVED` (só com evidência), têm texto em português e inglês, plano de ação no relatório do gestor e fixture de teste (`tests/fixtures/insecure_tracking.html`). Elas não entram na nota, para não mudar as notas de auditorias antigas.

## O que ainda depende do dono

1. **Política de privacidade e termos de uso do próprio DataTrust**: o site não tem essas páginas. A LGPD (arts. 9 e 41) pede informar quem é o controlador, o contato do encarregado (DPO), finalidades e retenção. Precisa dos dados da empresa (razão social, CNPJ, e-mail do encarregado).
2. **Prazo de retenção dos relatórios**: hoje ficam guardados até o usuário apagar. Recomendado definir um prazo (por exemplo, 12 meses).
3. **Exclusão completa da conta**: apagar o login no Supabase exige a chave de serviço. Hoje o usuário apaga o histórico sozinho; a exclusão do login fica por pedido ao administrador.
4. **IP real atrás do Railway**: o `uvicorn` confia em `X-Forwarded-For` de qualquer origem, então o limite por IP pode ser burlado. O orçamento global de IA cobre o custo, mas o ideal é restringir `--forwarded-allow-ips` à rede do Railway.
5. **Dependências que pedem troca de versão maior**: `xlsx` (falhas só ao *ler* planilhas; o app só gera), `react-router-dom` 6 → 7 (falha de redirecionamento só com endereço vindo de terceiros, o que o app não faz) e `zod` 3 → 4. Ficam para uma atualização separada, com teste de todas as telas.

## Variáveis novas (todas opcionais)

`DATATRUST_MAX_BODY_BYTES` (padrão 6291456), `DATATRUST_RATE_LIMIT_CHAT` (20 por janela, por IP), `DATATRUST_RATE_LIMIT_CHAT_USER` (40 por janela, por conta), `DATATRUST_ANON_LLM_BUDGET` (60 chamadas de IA por janela para todos os visitantes somados), `DATATRUST_RATE_LIMIT_EXPLAIN` (60). A janela é `DATATRUST_RATE_WINDOW_S` (600 s).

## Como reportar uma falha

Escreva para o e-mail de contato do DataTrust com os passos para reproduzir. Não abra issue pública com detalhes de falha de segurança.
