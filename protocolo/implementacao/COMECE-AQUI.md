# Como ativar o sistema de protocolos — passo a passo

**Estado em 27/11/2026:** a interface de consulta, o formulário sem identificação, o painel administrativo, o Worker, o SQL e o Apps Script estão preparados no repositório. **Não existe servidor de produção configurado neste repositório:** o endereço da API permanece vazio em `protocolo/config.js` e nenhum formulário deve receber dados pessoais reais até os controles serem validados.

## Implantação facilitada na sua conta Cloudflare (recomendada)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fjassinks%2Fagenteacreditajoaoassink%2Ftree%2Fmain%2Fprotocolo%2Fimplementacao)

**Clique no botão acima** e autorize o acesso à SUA conta Cloudflare. O serviço **Deploy to Cloudflare** pode criar o Worker e o banco D1 e aplicar as migrações previstas nos scripts. Ele também poderá criar um novo repositório apenas com o serviço de protocolos, separado do site público. **Não é necessário comprar um domínio.** O serviço permanecerá com recebimento **desligado** até a configuração e revisão de privacidade.

Depois da implantação, falta criar o widget Turnstile para `jassinks.github.io`, cadastrar chaves privadas na área de secrets da Cloudflare (nunca no GitHub ou nesta conversa), e configurar o endereço público do Worker em `protocolo/config.js`. Confira o restante deste guia antes de receber dados reais.

**URL de implantação:** https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fjassinks%2Fagenteacreditajoaoassink%2Ftree%2Fmain%2Fprotocolo%2Fimplementacao

> Não compartilhe API tokens, ADMIN_TOKEN, ACCESS_PEPPER, TURNSTILE_SECRET, INGEST_TOKEN ou chaves de acompanhamento. O link público do Worker (`https://…workers.dev`) não é secreto.

## 1) Criar serviços na sua conta Cloudflare (alternativa manual)

Acesse [dash.cloudflare.com](https://dash.cloudflare.com). A conta pode ser a mesma usada em outros projetos, mas **não use os mesmos Workers, bancos, tokens nem secrets do FRESUNI**.

- Em **Workers & Pages**, crie um **Worker novo** chamado `joao-assink-protocolos`. Habilite o endereço `workers.dev`.
- Em **Storage & Databases → D1 SQL database**, crie um banco chamado `joao_assink_protocolos`.
- Abra o console SQL desse banco e execute o conteúdo completo de [schema.sql](schema.sql). Isso cria `submissions` e `updates`.
- Volte ao Worker e vincule o banco em **Settings → Bindings → D1 database** com o nome **DB** (exatamente assim).
- No editor do Worker, substitua o código inicial pelo conteúdo de [worker.js](worker.js) e publique.

## 2) Definir configurações privadas

No Worker, em **Settings → Variables and Secrets**, crie as variáveis comuns:

| Nome | Valor |
|---|---|
| `SITE_ORIGIN` | `https://jassinks.github.io` |
| `INTAKE_ENABLED` | `false` |
| `PRIVACY_READY` | `false` |

Crie também **quatro secrets**, com valores únicos e fortes: `ADMIN_TOKEN`, `INGEST_TOKEN`, `ACCESS_PEPPER` e `TURNSTILE_SECRET` (este último virá da configuração de segurança do próximo passo). Não publique nem envie os valores desses secrets no ChatGPT, GitHub, mensagens ou capturas de tela.

## 3) Proteção Turnstile

No Cloudflare, entre em **Turnstile**, crie um widget para **jassinks.github.io** e copie a **sitekey pública**. A **secret key** correspondente deve ficar somente no Worker como `TURNSTILE_SECRET`. O código do Worker valida o desafio no servidor, inclusive hostname e action. [Documentação oficial](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).

## 4) Conferir servidor

Abra o endereço do seu Worker seguido de `/api/health`. A resposta esperada, inicialmente, é:

```json
{"service":"joao-assink-protocolos","ready":true,"accepting_submissions":false}
```

Se `ready` estiver falso, revise o D1, a origem e os secrets. O recebimento deve continuar desligado.

## 5) Associar o GitHub Pages à API

No GitHub, edite [../config.js](../config.js), colocando **somente**:

- `apiBase`: URL pública HTTPS do Worker, sem barra no final
- `turnstileSiteKey`: sitekey **pública** do Turnstile

Não altere `privacyReady: false` nem `emailIntakeEnabled: false` nessa etapa. A consulta passará a reconhecer a API, mas o recebimento continuará travado.

## 6) Privacidade e processo humano

Antes de habilitar a coleta, conclua [o aviso de privacidade](../privacidade/index.html) com um contato para direitos dos titulares, base legal, prazo de conservação, acesso aos dados, procedimento de exclusão, medidas de segurança, eventual repasse a terceiros e como agir em caso de incidente. Defina quem fará a triagem, em qual prazo e como responderá. Evite processar documentos, informações de saúde, nomes de terceiros ou denúncias por este canal.

**Importante:** o responsável pela iniciativa é pessoal e independente de órgãos públicos. Não use instalações, contas ou recursos da Câmara Municipal nem dados do formulário para propaganda eleitoral.

## 7) Testes reais sem dados pessoais

Antes de abrir, em período de teste controlado, faça todos os itens com assuntos fictícios:

- Criar um protocolo pela página `/protocolo/enviar/`
- Receber protocolo e chave na tela
- Consultar com ambos os códigos na página `/protocolo/`
- Confirmar rejeição quando a chave estiver errada
- Atualizar andamento pelo painel `/protocolo/admin/` com credencial administrativa
- Verificar que a atualização aparece ao cidadão, mas não revela notas internas nem dados de terceiros
- Excluir um registro fictício e confirmar que deixou de estar acessível
- Simular erros de conexão e verificar ausência de perda silenciosa de registros

Para testar o envio, será necessário ativar temporariamente as flags com acesso controlado, e desativá-las novamente depois do teste. Proteja o painel administrativo com controle de acesso individual e autenticação multifator, sempre que disponível, e configure limitação de requisições antes de abrir ao público.

## 8) Abrir recebimento

Depois dos testes e de concluir o aviso de privacidade:

- No Cloudflare, altere `INTAKE_ENABLED` e `PRIVACY_READY` para `true`.
- No `protocolo/config.js`, altere `privacyReady` para `true`.
- Confirme que `/api/health` devolve `ready:true` e `accepting_submissions:true`.
- Confira a página e faça um envio com dados fictícios antes de anunciar o serviço.

Caso seja necessário interromper imediatamente, retorne `INTAKE_ENABLED` para `false`.

## 9) Ativar o caminho opcional por e-mail

O envio via Google Forms é independente do formulário direto. Caso deseje esse caminho, configure os campos e gatilhos do [google-apps-script.js](google-apps-script.js) no **formulário do próprio Google**, com `WORKER_URL` e `INGEST_TOKEN` nas propriedades privadas do script. Teste o e-mail de confirmação, a consulta e as notificações. **Só depois** altere `emailIntakeEnabled` para `true` no arquivo de configuração pública.

O formulário do Google deve avisar que não é anônimo, e não se deve encaminhar automaticamente dados para listas políticas.

## O que falta para a ativação

Além da configuração da conta Cloudflare e eventualmente Google, faltam duas decisões do responsável: **qual contato público atenderá solicitações de privacidade** e **por quanto tempo os registros serão mantidos**. Essas decisões devem constar no aviso antes da liberação.

Referências: [D1](https://developers.cloudflare.com/d1/get-started/), [Cloudflare Workers](https://developers.cloudflare.com/workers/), [Secrets](https://developers.cloudflare.com/workers/configuration/secrets/), [LGPD/ANPD](https://www.gov.br/anpd/pt-br).
