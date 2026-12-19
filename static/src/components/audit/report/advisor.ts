/**
 * Advisor: turns the canonical audit report into what a business owner needs in 30 seconds.
 *
 *  - Can I trust the numbers I use to decide where to invest?      -> verdicts
 *  - Which problem deserves my attention first, and why?            -> priorities (max 3) + whyFirst
 *  - What do I ask my team to do?                                    -> instruction (self-contained, copyable)
 *  - How will I know it was fixed?                                   -> validate
 *
 * Rules of the game (same as the scanner): nothing here invents data. A priority needs direct evidence
 * (status OBSERVED, a real severity, evidence strong enough). Anything weaker becomes a verification
 * QUESTION, never an alarm. Two sends to different tools/destinations never count as duplication.
 * Pure TypeScript with type-only imports, so it runs in node tests and works with old reports (missing fields).
 */
import type { AuditReport, Evidence, Finding } from '../types';

export type Lang = 'pt' | 'en';
export const langOf = (language: string): Lang => (language.toLowerCase().startsWith('pt') ? 'pt' : 'en');

export type Theme = 'numbers' | 'personal_data' | 'privacy' | 'coverage';
export type Who = 'measurement' | 'dev' | 'privacy';
export type Kind = 'priority' | 'question' | 'coverage' | 'info';

interface Copy { title: string; consequence: string; action: string; validate: string; question?: string }
interface RuleDef { theme: Theme; impact: number; who: Who; pt: Copy; en: Copy }

// ─── plain-language copy per rule ──────────────────────────────────────────────────────────────
// {dest} destination ("Google Analytics (G-123)") · {tools} tools involved · {times} repetitions · {cookies}
// {event} event name · {missing} missing fields · {page} page path. Unknown placeholders are removed.
const D = (theme: Theme, impact: number, who: Who, pt: Copy, en: Copy): RuleDef => ({ theme, impact, who, pt, en });

export const RULE_COPY: Record<string, RuleDef> = {
  // ── numbers used for investment decisions ──
  GA4_DUPLICATE_PURCHASE: D('numbers', 5, 'measurement', {
    title: 'Uma compra pode estar sendo contada duas vezes.',
    consequence: 'Isso pode inflar o total de vendas atribuído às campanhas e influenciar seu orçamento.',
    action: 'Revisem os {times} envios da mesma compra identificados na confirmação do pedido ({page}) para {dest}. Depois do ajuste, façam uma compra de teste e confirmem que o destino recebe um único registro para a transação.',
    validate: 'Uma compra de teste gera um único registro da transação no relatório de compras.',
    question: 'A mesma compra foi enviada mais de uma vez. Confirme com a equipe se os envios vão para o mesmo destino ou para propriedades diferentes de propósito.',
  }, {
    title: 'A purchase may be counted twice.',
    consequence: 'This can inflate the sales credited to your campaigns and skew your budget decisions.',
    action: 'Please review the {times} sends of the same purchase found on the order confirmation page ({page}) to {dest}. After the fix, place a test order and confirm the destination receives a single record for the transaction.',
    validate: 'A test order produces exactly one record of the transaction in the purchases report.',
    question: 'The same purchase was sent more than once. Ask the team whether the sends go to the same destination or to different properties on purpose.',
  }),
  GA4_DUPLICATE_PAGE_VIEW: D('numbers', 4, 'measurement', {
    title: 'As visitas do site podem estar sendo contadas em dobro.',
    consequence: 'Visitas e sessões infladas distorcem taxa de conversão e custo por visita das campanhas.',
    action: 'A mesma visualização de página foi enviada {times} vezes para {dest} em uma única carga de {page}. Removam o envio duplicado (tag de configuração e evento manual, ou instalação repetida). Depois, recarreguem a página com o modo de depuração ligado e confirmem um único envio.',
    validate: 'Ao abrir uma página, o modo de depuração mostra uma única visualização registrada.',
  }, {
    title: 'Site visits may be counted twice.',
    consequence: 'Inflated visits and sessions distort conversion rate and cost per visit of your campaigns.',
    action: 'The same page view was sent {times} times to {dest} in a single load of {page}. Remove the duplicate send (config tag plus manual event, or a repeated install). Then reload the page in debug mode and confirm a single send.',
    validate: 'Opening one page shows exactly one page view in debug mode.',
  }),
  META_PIXEL_DUPLICATE_PAGEVIEW: D('numbers', 4, 'measurement', {
    title: 'O Meta (Facebook/Instagram) pode estar contando visitas em dobro.',
    consequence: 'Públicos e otimização de anúncios no Meta passam a trabalhar com números inflados.',
    action: 'O evento de visita foi enviado {times} vezes para {dest} em uma única carga de {page}. Deixem um único disparo por página. Depois, confiram no Gerenciador de Eventos (ferramenta de teste) que aparece um único registro.',
    validate: 'O teste de eventos do Meta mostra um único registro de visita por página aberta.',
  }, {
    title: 'Meta (Facebook/Instagram) may be counting visits twice.',
    consequence: 'Audiences and ad optimisation in Meta end up working with inflated numbers.',
    action: 'The visit event was sent {times} times to {dest} in a single load of {page}. Keep a single fire per page, then confirm in Events Manager (test events) that only one record appears.',
    validate: 'Meta test events show one visit record per page opened.',
  }),
  META_PIXEL_DUPLICATE_INIT: D('numbers', 3, 'measurement', {
    title: 'O Meta (Facebook/Instagram) foi instalado duas vezes na mesma página.',
    consequence: 'Instalações repetidas costumam gerar eventos em dobro e dados de anúncios menos confiáveis.',
    action: 'O código do Meta ({dest}) foi iniciado {times} vezes em {page}. Mantenham uma única instalação (tema, plugin ou gerenciador de tags). Depois, confiram no teste de eventos do Meta que cada evento aparece uma vez.',
    validate: 'Cada evento aparece uma única vez no teste de eventos do Meta.',
  }, {
    title: 'Meta (Facebook/Instagram) is installed twice on the same page.',
    consequence: 'Repeated installs often send events twice and make ad data less reliable.',
    action: 'The Meta code ({dest}) was initialised {times} times on {page}. Keep a single install (theme, plugin or tag manager), then confirm in Meta test events that each event appears once.',
    validate: 'Each event appears once in Meta test events.',
  }),
  GTM_CONTAINER_LOADED_MULTIPLE_TIMES: D('numbers', 4, 'dev', {
    title: 'O gerenciador de tags foi carregado duas vezes.',
    consequence: 'Tudo o que está dentro dele pode disparar em dobro, inclusive conversões das campanhas.',
    action: 'O contêiner {dest} foi carregado {times} vezes em {page}. Mantenham um único código de instalação por página (verifiquem tema, plugins e código fixo). Depois, recarreguem a página e confirmem na aba Rede uma única carga.',
    validate: 'A aba Rede do navegador mostra o contêiner carregado uma única vez.',
  }, {
    title: 'The tag manager is loaded twice.',
    consequence: 'Everything inside it may fire twice, including campaign conversions.',
    action: 'Container {dest} was loaded {times} times on {page}. Keep a single install snippet per page (check theme, plugins and hard-coded code), then reload and confirm a single load in the Network tab.',
    validate: 'The browser Network tab shows the container loaded once.',
  }),
  EVENT_MISSING_REQUIRED_PARAMS: D('numbers', 4, 'measurement', {
    title: 'Um evento importante chega incompleto às ferramentas de análise.',
    consequence: 'Sem esses dados, relatórios de vendas e de campanhas podem ficar sem valor, moeda ou produtos.',
    action: 'O evento "{event}" foi enviado sem os campos: {missing}. Incluam esses campos no envio. Depois, repitam a ação no site com o modo de depuração ligado e confirmem que os campos aparecem preenchidos.',
    validate: 'O modo de depuração mostra o evento com todos os campos preenchidos.',
  }, {
    title: 'An important event reaches your analytics incomplete.',
    consequence: 'Without these fields, sales and campaign reports may lack value, currency or products.',
    action: 'The event "{event}" was sent without the fields: {missing}. Add them to the send, then repeat the action on the site in debug mode and confirm the fields are filled.',
    validate: 'Debug mode shows the event with every field filled.',
  }),
  PLACEHOLDER_TAG_ID: D('numbers', 3, 'dev', {
    title: 'Há um código de medição com identificador de exemplo publicado.',
    consequence: 'Esse código não mede nada e pode dar a falsa impressão de que a ferramenta está instalada.',
    action: 'Foi encontrado o identificador de exemplo {dest} em {page}. Substituam pelo identificador real ou removam o código. Depois, confirmem na aba Rede que os envios usam o identificador correto.',
    validate: 'Os envios observados usam o identificador real da conta.',
  }, {
    title: 'A tracking code with a placeholder ID is published.',
    consequence: 'That code measures nothing and can give the false impression the tool is installed.',
    action: 'The placeholder ID {dest} was found on {page}. Replace it with the real ID or remove the code, then confirm in the Network tab that sends use the right ID.',
    validate: 'Observed sends use the account’s real ID.',
  }),
  UNIVERSAL_ANALYTICS_LEGACY: D('numbers', 2, 'measurement', {
    title: 'O site ainda carrega a versão antiga do Google Analytics.',
    consequence: 'Essa versão não processa mais dados desde 2023: o código pesa no site e não gera relatórios.',
    action: 'Removam o código do Universal Analytics (analytics.js / ga()) de {page} e confirmem que a medição atual está no Google Analytics 4.',
    validate: 'A aba Rede não mostra mais carregamento de analytics.js.',
  }, {
    title: 'The site still loads the old Google Analytics.',
    consequence: 'That version stopped processing data in 2023: the code slows the site and produces no reports.',
    action: 'Remove the Universal Analytics code (analytics.js / ga()) from {page} and confirm current measurement runs on Google Analytics 4.',
    validate: 'The Network tab no longer shows analytics.js.',
  }),
  GA4_CONFIGURED_NO_COLLECTION_OBSERVED: D('numbers', 4, 'measurement', {
    title: 'O Google Analytics está instalado, mas não vimos envio de dados.',
    consequence: 'Se isso se repetir para visitantes reais, os relatórios ficam vazios ou incompletos.',
    action: 'O código do Google Analytics aparece em {page}, mas nenhum envio foi observado durante o teste. Verifiquem se o envio depende do consentimento ou de alguma condição e confirmem no modo de depuração que os dados chegam.',
    validate: 'O modo de depuração mostra eventos chegando ao Google Analytics.',
    question: 'O Google Analytics está instalado, mas não vimos envio de dados. Confirme com a equipe se isso é esperado (por exemplo, só depois do aceite de cookies).',
  }, {
    title: 'Google Analytics is installed, but we saw no data being sent.',
    consequence: 'If this also happens for real visitors, reports are empty or incomplete.',
    action: 'The Google Analytics code is on {page}, but no send was observed during the test. Check whether sending depends on consent or another condition and confirm in debug mode that data arrives.',
    validate: 'Debug mode shows events arriving in Google Analytics.',
    question: 'Google Analytics is installed, but we saw no data being sent. Ask the team whether that is expected (for example, only after cookie consent).',
  }),
  GTM_SNIPPET_REPEATED_IN_SOURCE: D('numbers', 2, 'dev', {
    title: 'O código do gerenciador de tags aparece repetido.',
    consequence: 'Se ele carregar duas vezes, as tags podem disparar em dobro.',
    action: 'O código de instalação de {dest} aparece mais vezes que o normal em {page}. Verifiquem se há instalação duplicada (tema, plugin ou código fixo) e mantenham uma só.',
    validate: 'A aba Rede mostra o contêiner carregado uma única vez.',
    question: 'O código do gerenciador de tags aparece repetido no código da página, mas não vimos carga duplicada. Peça para a equipe confirmar se há instalação duplicada.',
  }, {
    title: 'The tag manager code appears repeated.',
    consequence: 'If it loads twice, tags may fire twice.',
    action: 'The install code of {dest} appears more often than normal on {page}. Check for a duplicated install (theme, plugin or hard-coded) and keep one.',
    validate: 'The Network tab shows the container loaded once.',
    question: 'The tag manager code appears repeated in the page source, but we did not see a double load. Ask the team to confirm whether there is a duplicated install.',
  }),
  DATALAYER_REASSIGNED_AFTER_GTM: D('numbers', 2, 'dev', {
    title: 'Uma configuração do site pode apagar dados antes de serem medidos.',
    consequence: 'Eventos enviados antes dessa linha podem não chegar às ferramentas de análise.',
    action: 'Em {page}, a camada de dados (dataLayer) é redefinida depois do gerenciador de tags. Troquem por "window.dataLayer = window.dataLayer || [];" e confirmem no modo de visualização do gerenciador que os eventos continuam chegando.',
    validate: 'O modo de visualização do gerenciador de tags recebe todos os eventos da página.',
    question: 'O código da página sugere que uma configuração pode apagar dados antes de serem medidos. Peça para a equipe confirmar no modo de visualização do gerenciador de tags.',
  }, {
    title: 'A site setting may wipe data before it is measured.',
    consequence: 'Events sent before that line may never reach your analytics.',
    action: 'On {page}, the data layer (dataLayer) is redefined after the tag manager. Use "window.dataLayer = window.dataLayer || [];" and confirm in the tag manager preview mode that events still arrive.',
    validate: 'Tag manager preview receives every event on the page.',
    question: 'The page code suggests a setting may wipe data before it is measured. Ask the team to confirm in tag manager preview mode.',
  }),
  GA4_MULTIPLE_MEASUREMENT_IDS: D('numbers', 1, 'measurement', {
    title: 'O site envia dados para mais de uma conta do Google Analytics.',
    consequence: 'Pode ser intencional; se não for, os números ficam divididos entre contas.',
    action: 'Foram observados envios para {dest}. Confirmem se todas as contas são da empresa e se o envio para mais de uma é intencional.',
    validate: 'Cada conta que recebe dados tem um responsável e uma finalidade documentada.',
    question: 'O site envia dados para mais de uma conta do Google Analytics ({dest}). Isso não prova duplicação: confirme com a equipe se é intencional.',
  }, {
    title: 'The site sends data to more than one Google Analytics account.',
    consequence: 'It may be intentional; if not, your numbers are split across accounts.',
    action: 'Sends to {dest} were observed. Confirm every account belongs to the company and that sending to more than one is intended.',
    validate: 'Each receiving account has an owner and a documented purpose.',
    question: 'The site sends data to more than one Google Analytics account ({dest}). That does not prove duplication: ask the team whether it is intentional.',
  }),
  GTM_MULTIPLE_CONTAINERS: D('numbers', 1, 'measurement', {
    title: 'O site usa mais de um gerenciador de tags.',
    consequence: 'É válido, mas aumenta a chance de tags repetidas e regras de consentimento diferentes.',
    action: 'Foram observados os contêineres {dest}. Confirmem quem administra cada um e se não há tags iguais em mais de um.',
    validate: 'Lista de contêineres com responsável e sem tags repetidas entre eles.',
    question: 'O site usa mais de um gerenciador de tags ({dest}). Pergunte à equipe quem administra cada um e se não há tags repetidas entre eles.',
  }, {
    title: 'The site uses more than one tag manager.',
    consequence: 'Valid, but it raises the risk of repeated tags and conflicting consent rules.',
    action: 'Containers {dest} were observed. Confirm who manages each and that no tag is repeated across them.',
    validate: 'Container list with owners and no repeated tags.',
    question: 'The site uses more than one tag manager ({dest}). Ask the team who manages each and whether tags are repeated across them.',
  }),

  // ── personal data ──
  PII_VALUE_SENT_TO_THIRD_PARTY: D('personal_data', 5, 'dev', {
    title: 'Dados pessoais de visitantes podem estar indo para empresas de anúncios ou análise.',
    consequence: 'Envio de dado pessoal sem necessidade expõe clientes e a empresa e costuma violar as regras das próprias ferramentas.',
    action: 'O teste encontrou um valor com formato de {kind} sendo enviado para {tools}. Identifiquem qual tag inclui esse dado e removam o envio (ou usem o recurso oficial da ferramenta para dados protegidos). Depois, repitam a ação e confirmem na aba Rede que o valor não aparece mais.',
    validate: 'A aba Rede não mostra mais o dado pessoal nos envios para terceiros.',
  }, {
    title: 'Visitors’ personal data may be going to ad or analytics companies.',
    consequence: 'Sending personal data without need exposes customers and the company, and usually breaks the tools’ own rules.',
    action: 'The test found a value shaped like {kind} being sent to {tools}. Identify which tag includes it and remove it (or use the tool’s official protected-data feature). Then repeat the action and confirm in the Network tab that the value no longer appears.',
    validate: 'The Network tab no longer shows the personal data in third-party sends.',
  }),
  PII_VALUE_IN_DATALAYER: D('personal_data', 4, 'dev', {
    title: 'Dados pessoais ficam expostos para as ferramentas de marketing instaladas.',
    consequence: 'Qualquer tag do gerenciador pode ler e enviar esses dados a terceiros.',
    action: 'Um valor com formato de {kind} foi colocado na camada de dados (dataLayer) em {page}. Removam o dado ou substituam por um identificador que não identifique a pessoa. Depois, confirmem no modo de visualização do gerenciador de tags.',
    validate: 'O modo de visualização do gerenciador de tags não mostra mais o dado pessoal.',
  }, {
    title: 'Personal data is exposed to the installed marketing tools.',
    consequence: 'Any tag in the tag manager can read and send that data to third parties.',
    action: 'A value shaped like {kind} was placed in the data layer (dataLayer) on {page}. Remove it or replace it with a non-identifying ID, then confirm in tag manager preview mode.',
    validate: 'Tag manager preview no longer shows the personal data.',
  }),
  PII_VALUE_IN_FIRST_PARTY_URL: D('personal_data', 3, 'dev', {
    title: 'Dados pessoais aparecem em endereços (URLs) do próprio site.',
    consequence: 'URLs vão para históricos, registros de servidor e ferramentas de análise, espalhando o dado.',
    action: 'Um valor com formato de {kind} apareceu em um endereço ou requisição do próprio site ({page}). Passem o dado por outro meio (por exemplo, no corpo do formulário) e confirmem que ele some das URLs.',
    validate: 'As URLs observadas não contêm mais o dado pessoal.',
  }, {
    title: 'Personal data appears in the site’s own addresses (URLs).',
    consequence: 'URLs end up in histories, server logs and analytics, spreading the data.',
    action: 'A value shaped like {kind} appeared in a first-party address or request ({page}). Pass it another way (e.g. form body) and confirm it is gone from URLs.',
    validate: 'Observed URLs no longer contain the personal data.',
  }),
  PII_VALUE_IN_BROWSER_STORAGE: D('personal_data', 3, 'dev', {
    title: 'Dados pessoais ficam gravados no navegador do visitante.',
    consequence: 'Scripts de terceiros na página podem ler esse dado.',
    action: 'Um valor com formato de {kind} foi gravado em cookie ou armazenamento do navegador em {page}. Avaliem se é necessário; se for, protejam ou reduzam o dado. Depois, confirmem em Aplicativo > Armazenamento.',
    validate: 'O armazenamento do navegador não guarda mais o dado pessoal sem necessidade.',
  }, {
    title: 'Personal data is stored in the visitor’s browser.',
    consequence: 'Third-party scripts on the page can read it.',
    action: 'A value shaped like {kind} was stored in a cookie or browser storage on {page}. Check whether it is needed; if so, protect or reduce it. Then confirm in Application > Storage.',
    validate: 'Browser storage no longer keeps the personal data without need.',
  }),
  SITE_NOT_SERVED_OVER_HTTPS: D('personal_data', 5, 'dev', {
    title: 'O site abre sem conexão segura (sem HTTPS).',
    consequence: 'Tudo o que o visitante digita e o que as ferramentas coletam pode ser lido ou alterado por quem estiver na mesma rede.',
    action: 'A página {page} terminou de carregar em http://. Configurem HTTPS em todas as páginas, redirecionem http:// para https:// e ativem HSTS no servidor.',
    validate: 'Ao abrir o endereço com http://, o navegador termina em https:// com o cadeado.',
  }, {
    title: 'The site opens without a secure connection (no HTTPS).',
    consequence: 'Anything the visitor types and anything the tools collect can be read or altered by anyone on the same network.',
    action: 'The page {page} finished loading on http://. Set up HTTPS on every page, redirect http:// to https:// and enable HSTS on the server.',
    validate: 'Opening the address with http:// ends on https:// with the padlock.',
  }),
  TRACKING_OVER_INSECURE_HTTP: D('personal_data', 4, 'dev', {
    title: 'Ferramentas de marketing enviam dados sem criptografia.',
    consequence: 'Identificadores dos visitantes podem ser interceptados e o código das tags pode ser adulterado no caminho.',
    action: 'Foram observadas requisições de {tools} em http:// (sem criptografia) em {page}. Troquem os endereços fixos em http:// por https:// nos códigos das tags, pixels de imagem e endpoints do servidor.',
    validate: 'Na aba Rede do navegador, nenhuma requisição de rastreamento usa http://.',
  }, {
    title: 'Marketing tools send data without encryption.',
    consequence: 'Visitor identifiers can be intercepted and tag code can be tampered with in transit.',
    action: 'Requests from {tools} over plain http:// were observed on {page}. Replace hard-coded http:// addresses with https:// in tag code, image pixels and server endpoints.',
    validate: 'In the browser Network tab, no tracking request uses http://.',
  }),
  CREDENTIAL_LIKE_PARAMETER: D('personal_data', 4, 'dev', {
    title: 'Algo com aparência de senha ou chave de acesso foi enviado.',
    consequence: 'Se for uma credencial real, alguém de fora pode usá-la.',
    action: 'Foi observado um parâmetro com aparência de credencial em {page}. Verifiquem se é uma chave real; se for, troquem a chave e removam o envio.',
    validate: 'O parâmetro não aparece mais e a chave antiga foi revogada.',
  }, {
    title: 'Something that looks like a password or access key was sent.',
    consequence: 'If it is a real credential, outsiders could use it.',
    action: 'A credential-like parameter was observed on {page}. Check whether it is a real key; if so, rotate it and remove the send.',
    validate: 'The parameter no longer appears and the old key was revoked.',
  }),
  HASHED_IDENTIFIER_SENT: D('personal_data', 1, 'privacy', {
    title: 'Identificadores criptografados (hash) são enviados a ferramentas de anúncios.',
    consequence: 'É uma prática comum de mensuração, mas ainda é dado pessoal e precisa de base legal.',
    action: 'Foram observados identificadores com hash enviados para {tools}. Confirmem a finalidade e a base legal desse envio.',
    validate: 'Finalidade e base legal documentadas.',
    question: 'Identificadores criptografados (hash) são enviados para {tools}. Confirme com o responsável por privacidade se a finalidade está documentada.',
  }, {
    title: 'Hashed identifiers are sent to ad tools.',
    consequence: 'A common measurement practice, but still personal data that needs a legal basis.',
    action: 'Hashed identifiers sent to {tools} were observed. Confirm the purpose and legal basis.',
    validate: 'Purpose and legal basis documented.',
    question: 'Hashed identifiers are sent to {tools}. Ask your privacy lead whether the purpose is documented.',
  }),
  PII_KEY_PATTERN: D('personal_data', 1, 'dev', {
    title: 'Há campos com nomes que costumam guardar dados pessoais.',
    consequence: 'Nenhum dado pessoal foi visto neles neste teste; vale conferir em ações reais (cadastro, compra).',
    action: 'Foram vistos campos com nomes como e-mail ou telefone em envios do site. Confirmem que eles não carregam dados reais de clientes.',
    validate: 'Em uma compra ou cadastro de teste, esses campos não levam dados pessoais.',
    question: 'Há campos com nomes que costumam guardar dados pessoais, mas sem valor pessoal observado. Peça para a equipe conferir em um cadastro ou compra de teste.',
  }, {
    title: 'Some fields have names that usually carry personal data.',
    consequence: 'No personal value was seen in them in this test; worth checking in real actions (sign-up, purchase).',
    action: 'Fields named like e-mail or phone were seen in the site’s sends. Confirm they do not carry real customer data.',
    validate: 'In a test sign-up or purchase, these fields carry no personal data.',
    question: 'Some fields have names that usually carry personal data, but no personal value was observed. Ask the team to check during a test sign-up or purchase.',
  }),

  // ── visitor choice / consent ──
  TRACKING_AFTER_REJECT: D('privacy', 5, 'dev', {
    title: 'O site continua enviando dados depois que o visitante recusa os cookies.',
    consequence: 'A escolha do visitante não está sendo respeitada, o que expõe a empresa e reduz a confiança dos clientes.',
    action: 'Depois do clique em "Recusar", o teste observou envios para {tools}. Façam a recusa bloquear essas ferramentas (regras do banner e do gerenciador de tags). Depois, em janela anônima, recusem os cookies e confirmem na aba Rede que os envios não acontecem.',
    validate: 'Após recusar em janela anônima, não há envios para as ferramentas listadas.',
  }, {
    title: 'The site keeps sending data after the visitor rejects cookies.',
    consequence: 'The visitor’s choice is not being respected, which exposes the company and erodes customer trust.',
    action: 'After clicking "Reject", the test observed sends to {tools}. Make rejection block these tools (banner and tag manager rules). Then, in a private window, reject cookies and confirm in the Network tab that the sends stop.',
    validate: 'After rejecting in a private window, there are no sends to the listed tools.',
  }),
  TRACKING_COOKIES_SET_AFTER_REJECT: D('privacy', 4, 'dev', {
    title: 'Cookies de rastreamento são gravados mesmo depois da recusa.',
    consequence: 'O visitante recusou, mas continua sendo marcado para anúncios ou análise.',
    action: 'Após o clique em "Recusar", apareceram os cookies {cookies}. Descubram qual script grava esses cookies e condicionem-no ao consentimento. Depois, em janela anônima, recusem e confirmem que os cookies não aparecem.',
    validate: 'Após recusar em janela anônima, os cookies listados não são gravados.',
  }, {
    title: 'Tracking cookies are set even after rejection.',
    consequence: 'The visitor said no, but is still being tagged for ads or analytics.',
    action: 'After clicking "Reject", cookies {cookies} appeared. Find which script sets them and make it wait for consent. Then reject in a private window and confirm the cookies are not set.',
    validate: 'After rejecting in a private window, the listed cookies are not set.',
  }),
  CONSENT_MODE_GRANTED_AFTER_REJECT: D('privacy', 4, 'dev', {
    title: 'O Google recebe "autorizado" mesmo quando o visitante recusa.',
    consequence: 'As ferramentas do Google tratam o visitante como se tivesse aceitado.',
    action: 'Depois da recusa, os envios ao Google Analytics indicaram armazenamento autorizado. Ajustem o banner para atualizar o sinal de consentimento do Google como "negado" na recusa e confirmem no modo de depuração.',
    validate: 'Após recusar, os envios ao Google indicam consentimento negado.',
  }, {
    title: 'Google is told "granted" even when the visitor rejects.',
    consequence: 'Google tools treat the visitor as if they had accepted.',
    action: 'After rejection, Google Analytics sends indicated storage granted. Make the banner update Google’s consent signal to "denied" on rejection and confirm in debug mode.',
    validate: 'After rejecting, sends to Google indicate consent denied.',
  }),
  TRACKING_BEFORE_CONSENT_INTERACTION: D('privacy', 4, 'privacy', {
    title: 'Ferramentas de marketing recebem dados antes de o visitante escolher.',
    consequence: 'O visitante ainda não respondeu ao banner e os dados já saíram, o que pode exigir revisão do bloqueio.',
    action: 'Com o banner aberto e sem nenhum clique, o teste observou envios para {tools}. Revisem o bloqueio das ferramentas não essenciais até a escolha do visitante e repitam o teste em janela anônima, sem clicar no banner.',
    validate: 'Em janela anônima, sem clicar no banner, não há envios para as ferramentas listadas.',
  }, {
    title: 'Marketing tools receive data before the visitor chooses.',
    consequence: 'The visitor has not answered the banner yet and data already left, which may require reviewing the blocking.',
    action: 'With the banner open and no click, the test observed sends to {tools}. Review the blocking of non-essential tools until the visitor chooses and repeat the test in a private window without clicking the banner.',
    validate: 'In a private window, without clicking the banner, there are no sends to the listed tools.',
  }),
  CONSENT_MODE_DEFAULT_GRANTED: D('privacy', 3, 'dev', {
    title: 'O site diz ao Google que o visitante aceitou antes de ele escolher.',
    consequence: 'Ferramentas do Google podem gravar cookies antes da escolha.',
    action: 'O estado inicial de consentimento enviado ao Google já vem como autorizado. Configurem o padrão como "negado" até a escolha e confirmem no modo de depuração.',
    validate: 'Antes de qualquer clique, o estado de consentimento do Google aparece como negado.',
  }, {
    title: 'The site tells Google the visitor accepted before they choose.',
    consequence: 'Google tools may set cookies before the choice.',
    action: 'The initial consent state sent to Google is already granted. Set the default to "denied" until the choice and confirm in debug mode.',
    validate: 'Before any click, Google’s consent state shows denied.',
  }),
  CONSENT_MODE_DEFAULT_AFTER_TAG: D('privacy', 3, 'dev', {
    title: 'O sinal de consentimento do Google é definido tarde demais.',
    consequence: 'Algumas tags do Google podem disparar antes de saber a escolha do visitante.',
    action: 'Em {page}, uma tag do Google é carregada antes do estado padrão de consentimento. Movam a definição do consentimento para antes de qualquer tag do Google e confirmem no modo de visualização.',
    validate: 'O modo de visualização mostra o consentimento definido antes da primeira tag.',
  }, {
    title: 'Google’s consent signal is set too late.',
    consequence: 'Some Google tags may fire before knowing the visitor’s choice.',
    action: 'On {page}, a Google tag loads before the default consent state. Move the consent default before any Google tag and confirm in preview mode.',
    validate: 'Preview shows consent set before the first tag.',
  }),
  CONSENT_MODE_SET_LATE_FLAG: D('privacy', 3, 'dev', {
    title: 'O próprio Google sinalizou que o consentimento foi definido tarde.',
    consequence: 'Algumas tags podem ter disparado antes de saber a escolha do visitante.',
    action: 'Os envios ao Google trazem o aviso de consentimento definido tarde. Coloquem a definição do consentimento antes de qualquer tag do Google e confirmem no modo de depuração.',
    validate: 'Os envios ao Google não trazem mais o aviso.',
  }, {
    title: 'Google itself flagged that consent was set late.',
    consequence: 'Some tags may have fired before knowing the visitor’s choice.',
    action: 'Google sends carry the late-consent flag. Set consent before any Google tag and confirm in debug mode.',
    validate: 'Google sends no longer carry the flag.',
  }),
  SCRIPT_BEFORE_CMP_IN_SOURCE: D('privacy', 2, 'dev', {
    title: 'Um código de rastreamento aparece antes do banner de cookies.',
    consequence: 'Se ele rodar antes do banner, dados podem sair antes da escolha do visitante.',
    action: 'Em {page}, um script de rastreamento aparece antes da plataforma de consentimento no código. Confirmem se ele espera a escolha do visitante; se não, movam ou condicionem o script.',
    validate: 'Sem clicar no banner, o script não envia dados.',
    question: 'Um código de rastreamento aparece antes do banner de cookies no código da página. Peça para a equipe confirmar se ele espera a escolha do visitante.',
  }, {
    title: 'A tracking script appears before the cookie banner.',
    consequence: 'If it runs before the banner, data may leave before the visitor chooses.',
    action: 'On {page}, a tracking script appears before the consent platform in the code. Confirm it waits for the visitor’s choice; if not, move or gate it.',
    validate: 'Without clicking the banner, the script sends no data.',
    question: 'A tracking script appears before the cookie banner in the page code. Ask the team to confirm it waits for the visitor’s choice.',
  }),
  TRACKING_WITHOUT_OBSERVED_CMP: D('privacy', 3, 'privacy', {
    title: 'O site envia dados a ferramentas de marketing e não mostrou banner de cookies.',
    consequence: 'Pode haver outra base legal ou banner só para algumas regiões; sem isso, o visitante não teria escolha.',
    action: 'O teste observou envios para {tools} e nenhuma plataforma de consentimento. Confirmem com o responsável por privacidade qual base legal sustenta cada ferramenta e se existe banner para outras regiões.',
    validate: 'Documento com finalidade e base legal por ferramenta e, se aplicável, banner verificado.',
    question: 'O site envia dados para {tools} e não mostrou banner de cookies neste teste. Confirme com o responsável por privacidade qual é a base legal e se o banner aparece em outras situações.',
  }, {
    title: 'The site sends data to marketing tools and showed no cookie banner.',
    consequence: 'There may be another legal basis or a region-only banner; otherwise visitors have no choice.',
    action: 'The test observed sends to {tools} and no consent platform. Confirm with your privacy lead which legal basis supports each tool and whether a banner exists for other regions.',
    validate: 'Document with purpose and legal basis per tool and, if applicable, a verified banner.',
    question: 'The site sends data to {tools} and showed no cookie banner in this test. Ask your privacy lead about the legal basis and whether the banner appears in other situations.',
  }),
  CONSENT_MODE_V2_SIGNALS_MISSING: D('privacy', 2, 'measurement', {
    title: 'O sinal de consentimento do Google está incompleto.',
    consequence: 'Recursos de anúncios do Google que dependem desse sinal podem perder conversões medidas.',
    action: 'O sinal de consentimento enviado ao Google não traz os campos de anúncios exigidos (ad_user_data e ad_personalization). Incluam esses campos no banner e confirmem no modo de depuração.',
    validate: 'O modo de depuração mostra os quatro sinais de consentimento.',
  }, {
    title: 'Google’s consent signal is incomplete.',
    consequence: 'Google Ads features relying on that signal may lose measured conversions.',
    action: 'The consent signal sent to Google lacks the required ad fields (ad_user_data and ad_personalization). Add them in the banner and confirm in debug mode.',
    validate: 'Debug mode shows the four consent signals.',
  }),
  CONSENT_MODE_NOT_OBSERVED: D('privacy', 2, 'measurement', {
    title: 'Não vimos o sinal de consentimento do Google.',
    consequence: 'Sem ele, as ferramentas do Google não sabem a escolha do visitante.',
    action: 'Nenhum sinal de consentimento do Google (Consent Mode) foi observado. Confirmem se o site precisa dele e, se sim, configurem no banner.',
    validate: 'O modo de depuração mostra o estado de consentimento do Google.',
    question: 'Não vimos o sinal de consentimento do Google neste teste. Pergunte à agência se ele é usado no site.',
  }, {
    title: 'We did not see Google’s consent signal.',
    consequence: 'Without it, Google tools do not know the visitor’s choice.',
    action: 'No Google consent signal (Consent Mode) was observed. Confirm whether the site needs it and, if so, configure it in the banner.',
    validate: 'Debug mode shows Google’s consent state.',
    question: 'We did not see Google’s consent signal in this test. Ask your agency whether the site uses it.',
  }),
  POLICY_LINK_NOT_OBSERVED: D('privacy', 2, 'privacy', {
    title: 'Não encontramos link para a política de privacidade na página inicial.',
    consequence: 'O visitante pode não encontrar como os dados dele são usados.',
    action: 'Nenhum link para política de privacidade ou de cookies foi encontrado na página inicial. Adicionem um link visível (rodapé ou banner).',
    validate: 'A página inicial mostra um link para a política de privacidade.',
    question: 'Não encontramos link para a política de privacidade na página inicial. Confirme se ele existe em outro lugar visível.',
  }, {
    title: 'We found no privacy policy link on the home page.',
    consequence: 'Visitors may not find how their data is used.',
    action: 'No privacy or cookie policy link was found on the home page. Add a visible link (footer or banner).',
    validate: 'The home page shows a privacy policy link.',
    question: 'We found no privacy policy link on the home page. Confirm whether it exists somewhere visible.',
  }),
  REJECT_TIMING_AMBIGUOUS: D('privacy', 2, 'dev', {
    title: 'Alguns envios aconteceram junto com o clique de recusa.',
    consequence: 'Não dá para afirmar se ocorreram antes ou depois da escolha.',
    action: 'Alguns envios coincidiram com o clique em "Recusar". Repitam o teste em janela anônima e confirmem se esses envios acontecem depois da recusa.',
    validate: 'Após recusar, nenhum envio novo para as ferramentas listadas.',
    question: 'Alguns envios aconteceram junto com o clique de recusa. Peça para a equipe repetir o teste e confirmar se ocorrem depois da escolha.',
  }, {
    title: 'Some sends happened at the same time as the reject click.',
    consequence: 'We cannot tell whether they happened before or after the choice.',
    action: 'Some sends coincided with the "Reject" click. Repeat the test in a private window and confirm whether they happen after rejection.',
    validate: 'After rejecting, no new sends to the listed tools.',
    question: 'Some sends coincided with the reject click. Ask the team to repeat the test and confirm whether they happen after the choice.',
  }),
};

// Findings that describe the SCAN (what could not be tested), not the site.
export const COVERAGE_RULES = new Set(['CONSENT_REJECT_MANUAL_VERIFICATION', 'CONSENT_ACCEPT_MANUAL_VERIFICATION',
  'CONSENT_BEHAVIOR_UNVERIFIED', 'SCAN_STATIC_ONLY', 'POSSIBLE_BOT_PROTECTION', 'REQUESTS_BLOCKED_BY_SSRF_GUARD', 'EVENT_CODE_CANDIDATES_NOT_FIRED']);

// ─── helpers ───────────────────────────────────────────────────────────────────────────────────
const arr = <T>(v: T[] | null | undefined): T[] => (Array.isArray(v) ? v : []);

/** Old or partial reports: fill every list the views read, never inventing values. */
export function normalizeReport(r: AuditReport): AuditReport {
  const x: Record<string, unknown> = { ...r };
  x.findings = arr(r.findings).map((f) => ({ ...f, evidence_ids: arr(f.evidence_ids), pages: arr(f.pages) }));
  x.tags = arr(r.tags); x.evidence = arr(r.evidence); x.cookies = arr(r.cookies); x.storage = arr(r.storage);
  x.pages = arr(r.pages); x.limitations = arr(r.limitations); x.policy_links = arr(r.policy_links);
  x.events = { events: arr(r.events?.events), code_candidates: arr(r.events?.code_candidates) };
  x.scores = r.scores && r.scores.overall ? { ...r.scores, axes: r.scores.axes || {} } : { version: '', overall: { score: null }, axes: {} };
  return x as unknown as AuditReport;
}

const pathOf = (u?: string) => {
  if (!u) return '';
  try { const p = new URL(u); return p.pathname === '/' ? `${p.host}/` : `${p.host}${p.pathname}`; } catch { return u; }
};
const listJoin = (items: string[], lang: Lang) => {
  const u = Array.from(new Set(items.filter(Boolean)));
  if (u.length <= 1) return u[0] || '';
  return `${u.slice(0, -1).join(', ')} ${lang === 'pt' ? 'e' : 'and'} ${u[u.length - 1]}`;
};
const VENDOR_NAMES: Record<string, string> = {
  ga4: 'Google Analytics', gtm: 'Google Tag Manager', meta_pixel: 'Meta (Facebook/Instagram)', google_ads: 'Google Ads',
  tiktok_pixel: 'TikTok', linkedin_insight: 'LinkedIn', microsoft_uet: 'Microsoft Ads', hotjar: 'Hotjar', clarity: 'Microsoft Clarity',
};
const DISPLAY_ALIASES: Record<string, string> = {
  'google analytics 4': 'Google Analytics', 'ga4': 'Google Analytics', 'meta pixel': 'Meta (Facebook/Instagram)', 'facebook pixel': 'Meta (Facebook/Instagram)',
  'google tag manager': 'Google Tag Manager', 'tiktok pixel': 'TikTok', 'linkedin insight tag': 'LinkedIn', 'microsoft uet': 'Microsoft Ads',
};
/** One plain name per tool, whether the report gives an id ("meta_pixel") or a display name ("Meta Pixel"). */
export const vendorName = (v: string) => VENDOR_NAMES[v] || DISPLAY_ALIASES[String(v).toLowerCase()] || String(v).replace(/_/g, ' ');

export interface EvidenceFacts {
  pages: string[]; destinations: string[]; tools: string[]; records: number; shown: number; phases: string[];
  examples: Evidence[]; tids: string[];
}

/** What supports a finding, in facts a manager can read: page, destination, number of records. */
export function evidenceFacts(f: Finding, r: AuditReport): EvidenceFacts {
  const idx = new Map(arr(r.evidence).map((e) => [e.id, e]));
  const ev = f.evidence_ids.map((i) => idx.get(i)).filter(Boolean) as Evidence[];
  const tids = new Set<string>(); const dests = new Set<string>(); const tools = new Set<string>(); const phases = new Set<string>();
  for (const e of ev) {
    phases.add(e.phase);
    const p = e.parsed || {};
    for (const g of arr<{ tid?: string }>(p.ga4_events)) if (g?.tid) tids.add(String(g.tid));
    if (p.meta?.pixel_id) dests.add(`Meta ${p.meta.pixel_id}`);
    for (const v of arr<string>(p.beacon_vendors)) tools.add(vendorName(v));
    if (e.vendor_hint) tools.add(vendorName(e.vendor_hint));
  }
  const d = f.data || {};
  if (d.tid) tids.add(String(d.tid));
  tids.forEach((t) => dests.add(`Google Analytics ${t}`));
  if (d.pixel) dests.add(`Meta ${d.pixel}`);
  if (d.container) dests.add(String(d.container));
  for (const id of arr<string>(d.ids)) dests.add(String(id));
  for (const v of arr<string>(d.vendors)) tools.add(vendorName(String(v)));
  if (f.vendor) tools.add(vendorName(f.vendor));
  return {
    pages: arr(f.pages), destinations: Array.from(dests), tools: Array.from(tools), records: f.evidence_ids.length, shown: ev.length,
    phases: Array.from(phases), examples: ev.slice(0, 3), tids: Array.from(tids),
  };
}

/** Evidence strength 0..3. A claim of duplication across DIFFERENT destinations or sessions is not evidence of duplication. */
export function evidenceStrength(f: Finding, r: AuditReport): { strength: number; downgraded: boolean } {
  let s = f.status === 'OBSERVED' ? (f.confidence === 'high' ? 3 : f.confidence === 'medium' ? 2 : 1) : f.status === 'INFERRED' ? 1 : 0;
  let downgraded = false;
  if (f.rule_id === 'GA4_DUPLICATE_PURCHASE' || f.rule_id === 'GA4_DUPLICATE_PAGE_VIEW') {
    const facts = evidenceFacts(f, r);
    const phases = new Set(facts.phases.filter((p) => p !== 'static'));
    // newer engines key duplicates by destination + session (data.tid); older reports did not.
    if (facts.tids.length !== 1 || phases.size > 1 || (!f.data?.tid && facts.shown < 2)) { s = Math.min(s, 1); downgraded = true; }
  }
  return { strength: s, downgraded };
}

const URGENCY: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1, needs_manual_review: 1, info: 0 };

export interface AdvisorItem {
  key: string; ruleId: string; kind: Kind; theme: Theme; who: Who;
  findings: Finding[]; primary: Finding;
  title: string; consequence: string; action: string; validate: string; question: string;
  impact: number; strength: number; urgency: number; score: number; facts: EvidenceFacts; known: boolean;
}

function fill(tpl: string, vars: Record<string, string>) {
  return tpl.replace(/\{(\w+)\}/g, (_m, k) => vars[k] || '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([.,;])/g, '$1').trim();
}

const KIND_LABEL: Record<string, Record<Lang, string>> = {
  email: { pt: 'e-mail', en: 'e-mail' }, phone: { pt: 'telefone', en: 'phone number' }, cpf: { pt: 'CPF', en: 'CPF (Brazilian tax ID)' },
  card: { pt: 'cartão de pagamento', en: 'payment card' },
};

function classify(f: Finding, def: RuleDef | undefined, strength: number, downgraded: boolean): Kind {
  if (COVERAGE_RULES.has(f.rule_id)) return 'coverage';
  if (f.status === 'NOT_OBSERVED') return f.severity === 'info' ? 'info' : 'question';
  if (f.severity === 'info') return def?.[ 'pt' ].question ? 'question' : 'info';
  if (f.status === 'UNVERIFIABLE' || f.status === 'INFERRED' || f.severity === 'needs_manual_review' || downgraded || strength < 2) return 'question';
  return 'priority';
}

/** One item per rule (several findings of the same rule are grouped: "2 occurrences"). */
export function buildItems(rIn: AuditReport, language: string): AdvisorItem[] {
  const r = normalizeReport(rIn);
  const lang = langOf(language);
  const groups = new Map<string, Finding[]>();
  for (const f of r.findings) {
    const { strength, downgraded } = evidenceStrength(f, r);
    const def = RULE_COPY[f.rule_id];
    const kind = classify(f, def, strength, downgraded);
    const key = `${kind}:${f.rule_id}`;
    groups.set(key, [...(groups.get(key) || []), f]);
  }
  const items: AdvisorItem[] = [];
  for (const [key, fs] of groups) {
    const kind = key.split(':')[0] as Kind;
    const sorted = [...fs].sort((a, b) => (URGENCY[b.severity] ?? 0) - (URGENCY[a.severity] ?? 0) || a.id.localeCompare(b.id));
    const primary = sorted[0];
    const def = RULE_COPY[primary.rule_id];
    const facts = evidenceFacts(primary, r);
    const strength = Math.max(...fs.map((f) => evidenceStrength(f, r).strength));
    const urgency = URGENCY[primary.severity] ?? 0;
    const impact = def?.impact ?? 2;
    const d = primary.data || {};
    const kinds = Array.from(new Set(fs.flatMap((f) => [f.data?.kind, ...arr<string>(f.data?.kinds)]).filter(Boolean) as string[]));
    const vars: Record<string, string> = {
      dest: listJoin(facts.destinations.length ? facts.destinations : facts.tools, lang),
      tools: listJoin(facts.tools.length ? facts.tools : facts.destinations, lang),
      times: d.times != null ? String(d.times) : String(Math.max(facts.records, 2)),
      cookies: arr<string>(d.cookies).join(', '),
      event: String(d.event || ''), missing: arr<string>(d.missing).join(', '),
      page: listJoin(facts.pages.map(pathOf), lang),
      kind: listJoin(kinds.map((k) => KIND_LABEL[k]?.[lang] || k), lang) || (lang === 'pt' ? 'dado pessoal' : 'personal data'),
    };
    const L = primary.localized;
    const c = def?.[lang];
    // Unknown rule (newer engine): fall back to the server-localized text, which is already plain language.
    const title = c ? fill(c.title, vars) : (L?.title || primary.title);
    const consequence = c ? fill(c.consequence, vars) : (L?.impact_possible || L?.impact_observed || primary.description);
    const action = c ? fill(c.action, vars) : (L?.ask || primary.recommendation || '');
    const validate = c ? fill(c.validate, vars) : (L?.confirm || primary.how_to_verify || '');
    const question = c?.question ? fill(c.question, vars)
      : (lang === 'pt' ? `${title} Peça para a equipe confirmar: ${action}` : `${title} Ask the team to confirm: ${action}`);
    const who: Who = def?.who || (L?.owner === 'privacy' ? 'privacy' : L?.owner === 'development' ? 'dev' : 'measurement');
    items.push({
      key, ruleId: primary.rule_id, kind, theme: def?.theme || (primary.category === 'privacy' ? 'personal_data' : primary.category === 'consent' ? 'privacy' : 'numbers'),
      who, findings: sorted, primary, title, consequence, action, validate, question,
      impact, strength, urgency, score: impact * 3 + strength * 2 + urgency * 2, facts, known: !!c,
    });
  }
  return items.sort((a, b) => b.score - a.score || a.primary.id.localeCompare(b.primary.id));
}

// ─── verdicts, coverage gaps and the manager summary ──────────────────────────────────────────
export type VerdictState = 'attention' | 'ok' | 'check' | 'unknown';
export interface Verdict { state: VerdictState; text: string }
export interface Gap { key: string; text: string }

const FAILED: string[] = ['failed', 'blocked', 'timeout', 'protocol_error'];

const T = {
  pt: {
    whoLabel: { measurement: 'Agência ou equipe de mídia e mensuração', dev: 'Desenvolvedor do site', privacy: 'Responsável por privacidade (DPO ou jurídico)' },
    numbersAttention: (tools: string) => `Há evidência de que parte dos números de ${tools} está distorcida. Corrija antes de usá-los para decidir investimento.`,
    numbersCheck: 'Não encontramos distorção comprovada, mas há pontos a confirmar com a equipe antes de confiar totalmente nos números.',
    numbersOk: (tools: string) => `Nos envios observados para ${tools}, não encontramos sinais de números distorcidos. Isso vale para as páginas testadas.`,
    numbersNone: 'Não vimos ferramentas de análise enviando dados nas páginas testadas, então não dá para avaliar os números.',
    numbersUnknown: 'Não foi possível avaliar: a auditoria não conseguiu observar o site funcionando.',
    privacyAttention: (first: string, more: number) => `${first}${more > 0 ? ` Há mais ${more} ${more === 1 ? 'ponto' : 'pontos'} de privacidade no plano de ação.` : ''}`,
    privacyCheck: 'Não vimos desrespeito à escolha do visitante, mas há pontos que precisam de confirmação.',
    privacyOk: 'Nos cenários testados, o site respeitou a escolha do visitante e não vimos dados pessoais sendo enviados.',
    privacyUnknown: 'Não foi possível testar a escolha do visitante nesta auditoria.',
    gapNoRuntime: 'O navegador de teste não conseguiu executar a página. Envios de dados e cookies não foram observados, então "nada encontrado" não significa "nada errado".',
    gapFailed: (m: string) => `A auditoria não foi concluída${m ? ` (${m})` : ''}. Nada aqui deve ser lido como "sem problemas".`,
    gapReject: 'Não conseguimos clicar em "Recusar" no banner. Ainda não sabemos o que o site faz quando o visitante recusa os cookies.',
    gapAccept: 'Não conseguimos clicar em "Aceitar" no banner. O comportamento após o aceite não foi testado.',
    gapConsentOff: 'Os cenários de aceitar e recusar cookies não foram testados nesta auditoria.',
    gapNoCmp: 'Nenhum banner de cookies foi encontrado, então os cenários de aceitar e recusar não puderam ser testados.',
    gapPages: (bad: number, total: number) => `${bad} de ${total} páginas não puderam ser analisadas.`,
    gapPurchase: 'Compras, carrinho e formulários não foram simulados. Problemas que só aparecem nessas etapas ficam fora deste resultado.',
    gapHidden: (shown: number, total: number, plan: string) => `Seu plano ${plan} mostra ${shown} de ${total} achados. As prioridades abaixo consideram apenas os achados liberados.`,
    gapRegion: 'O teste roda de um servidor; banners e tags que mudam por região podem se comportar de outro jeito para seus visitantes.',
    whyOnly: 'É a única prioridade sustentada pelos dados deste teste.',
    whyImpact: { numbers: 'afeta diretamente os números de vendas e campanhas que orientam seu investimento', personal_data: 'envolve dados pessoais de clientes saindo do site, o que tem o maior potencial de dano', privacy: 'acontece com todo visitante e envolve a escolha que ele fez sobre cookies', coverage: 'limita o que pôde ser verificado' } as Record<Theme, string>,
    whyFirst: (reason: string, strong: boolean) => `Vem primeiro porque ${reason}${strong ? ', e a evidência é direta.' : '.'}`,
    whyStrength: 'Vem primeiro porque tem a evidência mais direta entre as prioridades.',
    whyUrgency: 'Vem primeiro porque tem a maior urgência entre as prioridades, com impacto e evidência equivalentes.',
    conclusionFailed: 'Não foi possível concluir a auditoria. O resultado abaixo mostra só o que pôde ser verificado.',
    conclusionPartial: 'A auditoria foi parcial: parte do site não pôde ser observada.',
    conclusionNone: 'Nenhum problema sustentado pelos dados foi encontrado nas páginas e cenários testados.',
    conclusionQuestions: (n: number) => `Nenhum problema confirmado, mas ${n === 1 ? 'há 1 ponto' : `há ${n} pontos`} para confirmar com a equipe.`,
    conclusionSome: (n: number, first: string) => `Encontramos ${n === 1 ? '1 problema que merece' : `${n} problemas que merecem`} atenção. O mais importante: ${first.charAt(0).toLowerCase()}${first.slice(1)}`,
    copyHeader: (site: string, date: string) => `DataTrust Audit · ${site} · auditoria de ${date}`,
    copyProblem: 'Problema', copyWhy: 'Por que importa', copyDo: 'O que fazer', copyCheck: 'Como confirmar', copyEvidence: 'Evidência',
    copyQuestion: 'Pergunta para verificar', copyPlan: 'Plano de ação', copyWho: 'Quem executa',
    evRecords: (n: number) => `${n} ${n === 1 ? 'registro' : 'registros'}`, evPage: 'página', evDest: 'destino', evRef: 'ref.',
  },
  en: {
    whoLabel: { measurement: 'Agency or media/measurement team', dev: 'Website developer', privacy: 'Privacy lead (DPO or legal)' },
    numbersAttention: (tools: string) => `There is evidence that part of the ${tools} numbers is distorted. Fix it before using them to decide investment.`,
    numbersCheck: 'We found no proven distortion, but there are points to confirm with the team before fully trusting the numbers.',
    numbersOk: (tools: string) => `In the sends observed to ${tools}, we found no signs of distorted numbers. This holds for the pages tested.`,
    numbersNone: 'We saw no analytics tools sending data on the tested pages, so the numbers cannot be assessed.',
    numbersUnknown: 'Could not assess: the audit could not observe the site running.',
    privacyAttention: (first: string, more: number) => `${first}${more > 0 ? ` There ${more === 1 ? 'is 1 more privacy point' : `are ${more} more privacy points`} in the action plan.` : ''}`,
    privacyCheck: 'We saw no disregard for the visitor’s choice, but some points need confirmation.',
    privacyOk: 'In the tested scenarios, the site respected the visitor’s choice and we saw no personal data being sent.',
    privacyUnknown: 'The visitor’s choice could not be tested in this audit.',
    gapNoRuntime: 'The test browser could not run the page. Data sends and cookies were not observed, so "nothing found" does not mean "nothing wrong".',
    gapFailed: (m: string) => `The audit did not complete${m ? ` (${m})` : ''}. Nothing here should be read as "no problems".`,
    gapReject: 'We could not click "Reject" on the banner. We do not yet know what the site does when the visitor rejects cookies.',
    gapAccept: 'We could not click "Accept" on the banner. Behaviour after acceptance was not tested.',
    gapConsentOff: 'The accept and reject cookie scenarios were not tested in this audit.',
    gapNoCmp: 'No cookie banner was found, so the accept and reject scenarios could not be tested.',
    gapPages: (bad: number, total: number) => `${bad} of ${total} pages could not be analysed.`,
    gapPurchase: 'Purchases, cart and forms were not simulated. Problems that only show up in those steps are outside this result.',
    gapHidden: (shown: number, total: number, plan: string) => `Your ${plan} plan shows ${shown} of ${total} findings. The priorities below only consider released findings.`,
    gapRegion: 'The test runs from a server; banners and tags that change by region may behave differently for your visitors.',
    whyOnly: 'It is the only priority supported by this test’s data.',
    whyImpact: { numbers: 'it directly affects the sales and campaign numbers that guide your investment', personal_data: 'it involves customers’ personal data leaving the site, which has the greatest potential for harm', privacy: 'it happens to every visitor and concerns the choice they made about cookies', coverage: 'it limits what could be verified' } as Record<Theme, string>,
    whyFirst: (reason: string, strong: boolean) => `It comes first because ${reason}${strong ? ', and the evidence is direct.' : '.'}`,
    whyStrength: 'It comes first because it has the most direct evidence among the priorities.',
    whyUrgency: 'It comes first because it is the most urgent, with similar impact and evidence.',
    conclusionFailed: 'The audit could not be completed. The result below only shows what could be verified.',
    conclusionPartial: 'The audit was partial: part of the site could not be observed.',
    conclusionNone: 'No problem supported by the data was found on the pages and scenarios tested.',
    conclusionQuestions: (n: number) => `No confirmed problem, but ${n === 1 ? 'there is 1 point' : `there are ${n} points`} to confirm with the team.`,
    conclusionSome: (n: number, first: string) => `We found ${n === 1 ? '1 problem that deserves' : `${n} problems that deserve`} attention. The most important: ${first.charAt(0).toLowerCase()}${first.slice(1)}`,
    copyHeader: (site: string, date: string) => `DataTrust Audit · ${site} · audit of ${date}`,
    copyProblem: 'Problem', copyWhy: 'Why it matters', copyDo: 'What to do', copyCheck: 'How to confirm', copyEvidence: 'Evidence',
    copyQuestion: 'Question to verify', copyPlan: 'Action plan', copyWho: 'Who does it',
    evRecords: (n: number) => `${n} ${n === 1 ? 'record' : 'records'}`, evPage: 'page', evDest: 'destination', evRef: 'ref.',
  },
};
export const advisorText = (language: string) => T[langOf(language)];

export interface ManagerSummary {
  site: string; conclusion: string; numbers: Verdict; privacy: Verdict; gaps: Gap[];
  priorities: AdvisorItem[]; morePriorities: number; questions: AdvisorItem[]; whyFirst: string;
  items: AdvisorItem[]; scanFailed: boolean; partial: boolean;
}

export const siteOf = (r: AuditReport) => r.target?.final_url || r.target?.url || r.target?.input_url || '';

export function coverageGaps(rIn: AuditReport, language: string): Gap[] {
  const r = normalizeReport(rIn); const t = advisorText(language); const gaps: Gap[] = [];
  const runtime = !!r.capabilities?.runtime_js;
  if (FAILED.includes(r.status)) gaps.push({ key: 'failed', text: t.gapFailed(r.message || '') });
  else if (!runtime) gaps.push({ key: 'runtime', text: t.gapNoRuntime });
  if (runtime) {
    const phases = r.consent?.phases || {};
    const ci = r.capabilities?.consent_interaction || {};
    const st = (a: 'reject' | 'accept') => phases[a]?.interaction?.status || ci[a];
    const ran = !!(phases.reject || phases.accept) || ['performed', 'failed', 'manual_verification_required'].includes(String(ci.reject));
    if (st('reject') === 'not_applicable_no_cmp_observed' || (r.consent?.cmp_observed === false && ran)) gaps.push({ key: 'nocmp', text: t.gapNoCmp });
    else if (!ran || st('reject') === 'not_run') gaps.push({ key: 'consentoff', text: t.gapConsentOff });
    else {
      if (st('reject') !== 'performed') gaps.push({ key: 'reject', text: t.gapReject });
      if (st('accept') !== 'performed') gaps.push({ key: 'accept', text: t.gapAccept });
    }
  }
  const bad = r.pages.filter((p) => !['completed', 'partial'].includes(p.status)).length;
  if (r.pages.length > 1 && bad > 0) gaps.push({ key: 'pages', text: t.gapPages(bad, r.pages.length) });
  const purchaseSeen = r.events.events.some((e) => e.name === 'purchase' && e.sent_to_ga4);
  if (runtime && !purchaseSeen) gaps.push({ key: 'purchase', text: t.gapPurchase });
  const v = r.visibility; const fl = v?.lists?.findings;
  if (v && fl && fl.hidden > 0) gaps.push({ key: 'hidden', text: t.gapHidden(fl.released, fl.total, v.plan_name) });
  return gaps;
}

export function managerSummary(rIn: AuditReport, language: string): ManagerSummary {
  const r = normalizeReport(rIn); const lang = langOf(language); const t = T[lang];
  const items = buildItems(r, language);
  const all = items.filter((i) => i.kind === 'priority');
  const priorities = all.slice(0, 3);
  const questions = items.filter((i) => i.kind === 'question');
  const scanFailed = FAILED.includes(r.status);
  const runtime = !!r.capabilities?.runtime_js;
  const partial = !scanFailed && (r.status === 'partial' || !runtime);

  // Q1 — can I trust the numbers?
  const analyticsTools = r.tags.filter((tg) => tg.observed_firing && ['analytics', 'advertising', 'ads', 'tag_manager'].includes(tg.category)).map((tg) => vendorName(tg.vendor_id || tg.technology));
  const numbersP = all.filter((i) => i.theme === 'numbers');
  const numbersQ = questions.filter((i) => i.theme === 'numbers');
  const numbers: Verdict = !runtime || scanFailed ? { state: 'unknown', text: t.numbersUnknown }
    : numbersP.length ? { state: 'attention', text: t.numbersAttention(listJoin(numbersP.flatMap((i) => i.facts.tools.length ? i.facts.tools : ['Google Analytics']).slice(0, 3), lang)) }
      : numbersQ.length ? { state: 'check', text: t.numbersCheck }
        : analyticsTools.length ? { state: 'ok', text: t.numbersOk(listJoin(analyticsTools.slice(0, 4), lang)) }
          : { state: 'unknown', text: t.numbersNone };

  // privacy / visitor choice
  const gaps = coverageGaps(r, language);
  const privP = all.filter((i) => i.theme === 'privacy' || i.theme === 'personal_data');
  const privQ = questions.filter((i) => i.theme === 'privacy' || i.theme === 'personal_data');
  const consentUntested = gaps.some((g) => ['consentoff', 'reject', 'runtime', 'failed'].includes(g.key));
  const privacy: Verdict = privP.length ? { state: 'attention', text: t.privacyAttention(privP[0].title, privP.length - 1) }
    : !runtime || scanFailed ? { state: 'unknown', text: t.privacyUnknown }
      : privQ.length ? { state: 'check', text: t.privacyCheck }
        : consentUntested ? { state: 'unknown', text: t.privacyUnknown }
          : { state: 'ok', text: t.privacyOk };

  // why the first one comes first
  let whyFirst = '';
  if (priorities.length === 1) whyFirst = t.whyOnly;
  else if (priorities.length > 1) {
    const [a, b] = priorities;
    whyFirst = a.impact > b.impact ? t.whyFirst(t.whyImpact[a.theme], a.strength >= 3)
      : a.strength > b.strength ? t.whyStrength
        : a.urgency > b.urgency ? t.whyUrgency : t.whyFirst(t.whyImpact[a.theme], a.strength >= 3);
  }

  const conclusion = scanFailed ? t.conclusionFailed
    : all.length ? t.conclusionSome(all.length, priorities[0].title) + (partial ? ` ${t.conclusionPartial}` : '')
      : partial ? t.conclusionPartial
        : questions.length ? t.conclusionQuestions(questions.length) : t.conclusionNone;

  return { site: siteOf(r), conclusion, numbers, privacy, gaps, priorities, morePriorities: Math.max(0, all.length - 3), questions, whyFirst, items, scanFailed, partial };
}

/** Short, self-contained evidence line ("page X · destination Y · 2 records (ref. F-003)"). */
export function evidenceLine(item: AdvisorItem, language: string): string {
  const t = advisorText(language); const f = item.facts; const parts: string[] = [];
  if (f.pages.length) parts.push(`${t.evPage} ${f.pages.map(pathOf).slice(0, 2).join(', ')}`);
  if (f.destinations.length) parts.push(`${t.evDest} ${f.destinations.slice(0, 3).join(', ')}`);
  else if (f.tools.length) parts.push(f.tools.slice(0, 3).join(', '));
  if (f.records) parts.push(t.evRecords(f.records));
  return `${parts.join(' · ')} (${t.evRef} ${item.findings.map((x) => x.id).join(', ')})`;
}

/** Text that works on its own in WhatsApp/e-mail to the agency or developer. */
export function teamMessage(item: AdvisorItem, r: AuditReport, language: string, date: string): string {
  const t = advisorText(language);
  const host = pathOf(siteOf(r)).replace(/\/$/, '');
  if (item.kind === 'question') {
    return [t.copyHeader(host, date), '', `*${t.copyQuestion}:* ${item.question}`, '', `*${t.copyDo}:* ${item.action}`,
      `*${t.copyEvidence}:* ${evidenceLine(item, language)}`].join('\n');
  }
  return [t.copyHeader(host, date), '', `*${t.copyProblem}:* ${item.title}`, `*${t.copyWhy}:* ${item.consequence}`, '',
    `*${t.copyDo}:* ${item.action}`, `*${t.copyCheck}:* ${item.validate}`, `*${t.copyWho}:* ${t.whoLabel[item.who]}`, '',
    `*${t.copyEvidence}:* ${evidenceLine(item, language)}`].join('\n');
}

export function planMessage(items: AdvisorItem[], r: AuditReport, language: string, date: string): string {
  const t = advisorText(language);
  const host = pathOf(siteOf(r)).replace(/\/$/, '');
  const rows = items.map((it, i) => `${i + 1}. ${it.kind === 'question' ? it.question : it.title}\n   ${t.copyDo}: ${it.action}\n   ${t.copyCheck}: ${it.validate}\n   ${t.copyWho}: ${t.whoLabel[it.who]} (${t.evRef} ${it.findings.map((x) => x.id).join(', ')})`);
  return [`${t.copyHeader(host, date)} · ${t.copyPlan}`, '', ...rows].join('\n\n').replace('\n\n\n', '\n\n');
}

// ─── privacy: what the visitor could choose and what the site did ─────────────────────────────
export type Cell = { state: 'observed' | 'not_observed' | 'untestable' | 'na' | 'tested'; detail: string; evidence: string[]; flag?: boolean };
export interface ScenarioRow { key: 'tested' | 'banner' | 'sends' | 'cookies' | 'google'; cells: Record<'baseline' | 'accept' | 'reject', Cell> }

const COLLECTION_EXCLUDE = new Set(['gtm']);   // loading the tag manager script is not a data send

export function consentMatrix(rIn: AuditReport, language: string): { rows: ScenarioRow[]; tested: Record<string, boolean>; reasons: Record<string, string> } {
  const r = normalizeReport(rIn); const lang = langOf(language);
  const runtime = !!r.capabilities?.runtime_js;
  const phases = r.consent?.phases || {};
  const it = (p: 'accept' | 'reject') => phases[p]?.interaction;
  const tested = {
    baseline: runtime && (!!phases.baseline || r.evidence.some((e) => e.phase === 'baseline')),
    accept: runtime && it('accept')?.status === 'performed',
    reject: runtime && it('reject')?.status === 'performed',
  };
  const reasonOf = (p: 'accept' | 'reject') => {
    if (!runtime) return lang === 'pt' ? 'O navegador de teste não executou a página.' : 'The test browser did not run the page.';
    const s = it(p)?.status || r.capabilities?.consent_interaction?.[p];
    if (s === 'not_applicable_no_cmp_observed' || r.consent?.cmp_observed === false) return lang === 'pt' ? 'Nenhum banner de cookies encontrado.' : 'No cookie banner found.';
    if (!s || s === 'not_run') return lang === 'pt' ? 'Cenário não incluído nesta auditoria.' : 'Scenario not included in this audit.';
    if (s === 'manual_verification_required') return lang === 'pt' ? 'O botão não foi encontrado automaticamente; precisa de verificação manual.' : 'The button could not be found automatically; manual check needed.';
    return lang === 'pt' ? 'O clique no banner não pôde ser confirmado.' : 'The banner click could not be confirmed.';
  };
  const reasons: Record<string, string> = { baseline: tested.baseline ? '' : reasonOf('accept'), accept: tested.accept ? '' : reasonOf('accept'), reject: tested.reject ? '' : reasonOf('reject') };

  const sendsIn = (p: string) => r.evidence.filter((e) => e.phase === p && e.source_type === 'network'
    && arr<string>(e.parsed?.beacon_vendors).some((v) => !COLLECTION_EXCLUDE.has(v)) && (p === 'baseline' || e.after_interaction !== false));
  const cookiesIn = (p: string) => r.cookies.filter((c) => c.known_tracking_cookie && arr(c.observed_in).some((o) => String(o).startsWith(`${p}:`)));
  const gcsIn = (p: string) => Object.keys(r.consent?.consent_mode?.gcs_values?.[p] || {});

  const cell = (p: 'baseline' | 'accept' | 'reject', fn: () => Cell): Cell => (tested[p] ? fn() : { state: 'untestable', detail: reasons[p], evidence: [] });
  const P = ['baseline', 'accept', 'reject'] as const;
  const mk = (f: (p: typeof P[number]) => Cell) => Object.fromEntries(P.map((p) => [p, cell(p, () => f(p))])) as ScenarioRow['cells'];
  const yes = lang === 'pt' ? 'Sim' : 'Yes';
  const rows: ScenarioRow[] = [
    { key: 'tested', cells: Object.fromEntries(P.map((p) => [p, tested[p] ? { state: 'tested', detail: '', evidence: [] } : { state: 'untestable', detail: reasons[p], evidence: [] }])) as ScenarioRow['cells'] },
    { key: 'banner', cells: mk((p) => p !== 'baseline' ? { state: 'na', detail: '—', evidence: [] }
      : r.consent?.banner_visible_in_baseline ? { state: 'observed', detail: r.consent?.cmp_vendors?.length ? `${yes} (${r.consent.cmp_vendors.join(', ')})` : yes, evidence: [] }
        : { state: 'not_observed', detail: '', evidence: [] }) },
    { key: 'sends', cells: mk((p) => { const s = sendsIn(p); const tools = Array.from(new Set(s.flatMap((e) => arr<string>(e.parsed?.beacon_vendors)).map(vendorName)));
      // data leaving before a choice (with a banner on screen) or after rejection is what deserves attention
      const flag = p === 'reject' || (p === 'baseline' && !!r.consent?.banner_visible_in_baseline);
      return s.length ? { state: 'observed', detail: `${s.length} · ${tools.join(', ')}`, evidence: s.map((e) => e.id), flag } : { state: 'not_observed', detail: '', evidence: [] }; }) },
    { key: 'cookies', cells: mk((p) => { const c = cookiesIn(p);
      return c.length ? { state: 'observed', detail: c.map((x) => x.name).join(', '), evidence: c.flatMap((x) => x.evidence_ids), flag: p === 'reject' } : { state: 'not_observed', detail: '', evidence: [] }; }) },
    { key: 'google', cells: mk((p) => { const g = gcsIn(p);
      return g.length ? { state: 'observed', detail: g.join(', '), evidence: [] } : { state: 'not_observed', detail: '', evidence: [] }; }) },
  ];
  return { rows, tested, reasons };
}

// Official guidance (linked only, never turned into a verdict).
export const OFFICIAL_SOURCES = [
  { label: { pt: 'ANPD — guias orientativos oficiais (inclui o guia sobre cookies e proteção de dados pessoais)', en: 'ANPD (Brazil) — official guidance, including the guide on cookies and personal data protection' },
    url: 'https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes' },
  { label: { pt: 'Lei Geral de Proteção de Dados (Lei 13.709/2018) — texto oficial', en: 'Brazilian General Data Protection Law (Law 13,709/2018) — official text' },
    url: 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm' },
];
