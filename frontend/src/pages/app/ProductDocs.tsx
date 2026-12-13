import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BookOpenIcon, BooksIcon, CaretRightIcon, CheckCircleIcon, ClockIcon, CodeIcon, GearSixIcon, GitBranchIcon, HeadsetIcon, KanbanIcon, KeyboardIcon, LockKeyIcon, MagnifyingGlassIcon, RocketLaunchIcon, SparkleIcon, StackIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

type DocSection = {
  id: string;
  title: string;
  description: string;
  icon: typeof BookOpenIcon;
  content: Array<{ heading: string; body: string; steps?: string[]; code?: string; link?: { label: string; to: string } }>;
};

const sections: DocSection[] = [
  {
    id: "kb-start", title: "Ponta pé inicial: documentar do zero", description: "Base de conhecimento de um projeto sem documentação", icon: BooksIcon,
    content: [
      { heading: "O que você vai ter no final", body: "Uma pasta docs/kb no repositório com visão geral, módulos, cada fluxo de negócio de ponta a ponta (linha do tempo com entradas, saídas, tabelas e erros), decisões, glossário e o mapa do banco tabela por tabela com diagrama por módulo. O repositório é a fonte da verdade; o SisFlow espelha a branch principal, oferece busca, editor e página pública, e as esteiras de IA leem a documentação antes de mexer no código." },
      { heading: "1. Prepare o runner e o repositório", body: "O runner (sisflow-agent) precisa estar logado e com o repositório mapeado e ligado ao projeto. Dentro do repositório, kb init cria .sisflow/kb.yml (modelo, pasta, módulos e fontes do banco) e a pasta da KB com visão geral e glossário. Nada é sobrescrito.", code: "sisflow-agent login --url https://seu-sisflow --token sfa_...\nsisflow-agent repos scan .\nsisflow-agent kb init --action", steps: ["--action adiciona .github/workflows/sisflow-kb.yml: a cada push na main a pasta é espelhada no SisFlow (sem IA).", "No GitHub, crie o segredo SISFLOW_TOKEN (um token sfa_) e a variável SISFLOW_URL.", "Opcional: variável SISFLOW_KB_AI=true e segredo ANTHROPIC_API_KEY para a IA atualizar a doc em cada PR.", "--copy-template copia o modelo para .sisflow/kb/template/ se você quiser seu próprio padrão de documentação."] },
      { heading: "2. Instale as esteiras da KB", body: "Em Base de conhecimento → Projetos, o botão Esteiras da KB cria três esteiras prontas (moderador): Documentar projeto do zero, Criar adaptador de schema e Atualizar documentação. Elas são esteiras comuns: dá para editar passos, prompts e aprovações.", link: { label: "Abrir a base de conhecimento", to: "/app/knowledge-base" } },
      { heading: "3. Rode \"KB · Documentar projeto do zero\"", body: "Não precisa de card: em Base de conhecimento → Projetos, escolha o projeto e use Rodar esteira. Para ter a documentação só no SisFlow, sem pull request, escolha \"KB · Documentar projeto do zero (só no SisFlow)\": os documentos vão direto para a base de conhecimento (se a esteira não aparecer, clique em Esteiras da KB) (ou peça ao Claude Code: \"roda a esteira de documentação no projeto X\"). Se preferir acompanhar num card, dê play num card do projeto. A IA primeiro descobre e assimila o que já existe (README, wikis, docs soltas, comentários) para não duplicar, depois mapeia o banco, faz o inventário de fluxos e para numa aprovação: você confere a lista de fluxos antes do trabalho pesado. Aprovado, ela documenta cada fluxo seguindo o modelo, roda kb check e kb index e abre um PR em rascunho.", steps: ["Revise o PR como código: o que for dúvida fica em Perguntas em aberto, nunca inventado.", "Partes técnicas ficam marcadas e podem ser escondidas da página pública.", "Faça merge: a Action espelha a pasta no SisFlow."] },
      { heading: "4. Banco de dados: migrations, ORM ou formato próprio", body: "Para Flyway, Liquibase, Spring/JPA, Entity Framework, Prisma e afins, a esteira gera o schema canônico (sisflow.kb.schema/1) direto das fontes. Para um formato proprietário (por exemplo um dicionário em XML gigante gerado por outro sistema), rode \"KB · Criar adaptador de schema\": a IA não lê o arquivo inteiro; ela usa o perfil estrutural (kb profile), escreve um extrator em .sisflow/kb/adapters/ e confere o resultado contra o DDL real (kb compare) até bater. Se o gerador mora em outro repositório, dê acesso a ele no passo com a pasta REPO.", code: "sisflow-agent kb profile \"estrutura/**/*.xml\" --out perfil.md\nsisflow-agent kb compare schema.json ddl.sql\nsisflow-agent kb schema push schema.json\nsisflow-agent kb pull", steps: ["kb schema push envia o schema: o SisFlow gera um documento por tabela, um por módulo com diagrama ER e o índice do banco, e guarda as versões com o que mudou.", "kb pull traz esses documentos para o repositório. Na regeneração, só o trecho entre os marcadores kb:gen muda; o que pessoas escreveram fica.", "Marque colunas sensíveis com 🔒: elas nunca aparecem na página pública."] },
      { heading: "5. Mantenha atualizado", body: "Três caminhos, use os que fizerem sentido: o passo opcional da Action atualiza a doc em cada PR; a esteira \"KB · Atualizar documentação\" faz o mesmo a partir de um card; e quem edita pelo SisFlow tem as mudanças levadas ao repositório pelas esteiras (kb pull). Uma edição feita aqui nunca é sobrescrita pelo Git: se os dois mudarem, o SisFlow avisa o conflito." },
      { heading: "6. Publique (opcional)", body: "Em Projetos → Publicação, ligue a página pública, escolha o endereço e se ela mostra só negócio. Ela fica em /p/<endereço>, sem login, e só mostra documentos com visibility: public no frontmatter. O mapa do banco só entra se você ligar essa opção." },
      { heading: "Ferramentas para a IA (MCP do SisFlow)", body: "Dentro das esteiras e nas suas sessões do Claude Code com o MCP do SisFlow: sisflow_kb_template (modelo e especificações), sisflow_kb_profile (perfil de formato desconhecido), sisflow_kb_search e sisflow_kb_read (consultar a doc), sisflow_kb_write, sisflow_kb_upload_schema, sisflow_kb_pull, sisflow_kb_check, sisflow_kb_index e, fora de esteira, sisflow_kb_sync." },
      { heading: "Referência da CLI", body: "Todos os comandos têm ajuda em sisflow-agent kb help.", code: "kb init [--action] [--copy-template]   prepara o repositório\nkb check                               confere a doc contra o modelo\nkb index                               gera INDEX.md\nkb sync | kb pull [--ack]              repositório ⇄ SisFlow\nkb profile <arquivos>                  perfil de formato desconhecido\nkb validate <arquivo>                  schema, receita ou modelo\nkb compare <schema.json> <ddl.sql>     confere um adaptador\nkb schema push <schema.json>           gera a doc do banco\nkb search <texto>                      busca na doc do projeto" },
    ],
  },
  {
    id: "getting-started", title: "Primeiros passos", description: "Do workspace ao primeiro work item", icon: SparkleIcon,
    content: [
      { heading: "Como o SisFlow se organiza", body: "Uma empresa possui um workspace isolado. Dentro dele existem clientes, sistemas, projetos e times. O trabalho é registrado como work items e planejado em boards, backlogs e sprints." },
      { heading: "Configuração inicial recomendada", body: "O primeiro usuário confirmado recebe a administração do workspace.", steps: ["Crie ou revise o projeto em Organização → Projetos.", "Cadastre os times responsáveis e associe-os ao projeto.", "Revise o fluxo em Configurações → Fluxos e status.", "Configure prioridades, tipos, labels e SLAs.", "Convide usuários e atribua somente as permissões necessárias.", "Crie o primeiro work item ou importe o backlog."], link: { label: "Abrir projetos", to: "/app/projects" } },
    ],
  },
  {
    id: "hierarchy", title: "Hierarquia de trabalho", description: "Projetos, times e níveis de backlog", icon: StackIcon,
    content: [
      { heading: "Contexto", body: "A hierarquia operacional é workspace → projeto → time → sprint. Filtros refinam a visão, mas nunca atravessam o limite do workspace." },
      { heading: "Tipos de work item", body: "Use Iniciativa para objetivos estratégicos, Épico para grandes resultados, Feature para capacidade de produto, História para valor ao usuário e Tarefa/Bug para execução. Incidente, Solicitação e Mudança atendem a operação e suporte." },
      { heading: "Relacionamentos", body: "Pais sempre precisam estar acima dos filhos na hierarquia. Relacionamentos de bloqueio e dependência ajudam a expor riscos sem duplicar trabalho." },
    ],
  },
  {
    id: "boards", title: "Boards e backlog", description: "Planejamento Kanban, filtros e WIP", icon: KanbanIcon,
    content: [
      { heading: "Usar o board", body: "Escolha projeto, time e sprint. Busque pelo título ou código SF-123 e use Mais filtros para tipo, prioridade e label. Salve combinações frequentes como visões." },
      { heading: "Mover trabalho", body: "Arraste um cartão entre colunas ou altere o status no detalhe do item. Limites de WIP impedem novas entradas quando a coluna já possui trabalho demais." },
      { heading: "Leitura dos cartões", body: "Cor lateral e ícone identificam o tipo; prioridade, prazo, responsável, labels e pontos mostram o necessário para triagem rápida.", link: { label: "Abrir boards", to: "/app/board" } },
    ],
  },
  {
    id: "sprints", title: "Sprints e roadmap", description: "Capacidade, compromisso e datas", icon: ClockIcon,
    content: [
      { heading: "Planejar uma sprint", body: "Crie a sprint no contexto do projeto/time, defina objetivo e período, mova itens priorizados do backlog e só então ative. O SisFlow registra itens e pontos comprometidos." },
      { heading: "Concluir", body: "Ao concluir, itens finalizados compõem o resultado; itens abertos voltam ao backlog para replanejamento explícito." },
      { heading: "Roadmap", body: "Use datas de início e entrega para visualizar trabalho ao longo do tempo. O roadmap não substitui o board: ele responde quando; o board responde em que estado." },
    ],
  },
  {
    id: "support", title: "Suporte e manutenção", description: "Filas, comunicação, incidentes e SLA", icon: HeadsetIcon,
    content: [
      { heading: "Atendimento", body: "A Central de suporte reúne solicitações e incidentes. Respostas públicas chegam ao cliente; notas internas ficam visíveis apenas para a equipe." },
      { heading: "SLA", body: "Prioridade e política definem primeira resposta e resolução. Status configurados para pausar SLA interrompem a contagem enquanto o time aguarda o cliente." },
      { heading: "Vida do mantenedor", body: "Registre ambiente, severidade, impacto, reprodução, análise, resolução, branch, pull request e tempo gasto no mesmo item. Assine o item para acompanhar mudanças.", link: { label: "Abrir suporte", to: "/app/support" } },
    ],
  },
  {
    id: "delivery", title: "Código e entregas", description: "GitHub, GitLab, Jenkins, pipelines e deploy", icon: RocketLaunchIcon,
    content: [
      { heading: "Integrações", body: "Conecte um repositório ao projeto, mantenha tokens com o menor escopo possível e configure o webhook gerado. Segredos são criptografados no banco." },
      { heading: "Vincular código", body: "Inclua SF-123 no título, branch, commit ou pull/merge request para ligar o código ao work item." },
      { heading: "Jenkins", body: "Conecte uma conta técnica por API token, descubra jobs e adicione-os ao Delivery Center. Você pode disparar builds parametrizados, vincular work items, sincronizar fila e resultados e abrir o log sem sair do SisFlow. O callback HMAC é opcional: sem ele, use Sincronizar; com ele, os resultados chegam imediatamente." },
      { heading: "Deploy", body: "Ambientes podem exigir aprovação. Uma entrega registra versão, commit, pipeline, solicitante e work items. Rollbacks preservam o vínculo com a entrega original.", link: { label: "Abrir entregas", to: "/app/delivery" } },
    ],
  },
  {
    id: "timesheet", title: "Timesheet", description: "Apontamento rápido e revisão semanal", icon: ClockIcon,
    content: [
      { heading: "Registrar tempo", body: "Escolha o dia e o work item, informe horas e uma descrição curta do resultado. Cada entrada aceita no máximo 24 horas." },
      { heading: "Boas práticas", body: "Registre no mesmo dia, descreva o resultado em vez da atividade genérica e corrija diretamente na visão semanal. Moderadores podem consultar outros usuários; cada pessoa altera apenas os próprios lançamentos.", link: { label: "Abrir timesheet", to: "/app/timesheet" } },
    ],
  },
  {
    id: "people", title: "Pessoas e permissões", description: "Times, papéis e isolamento", icon: UsersThreeIcon,
    content: [
      { heading: "Papéis", body: "Cliente acompanha o trabalho permitido; Desenvolvedor executa; Moderador administra fluxos e operação; Administrador gerencia organização, integrações e acesso. Use sempre o menor nível necessário." },
      { heading: "Multi-tenant", body: "Usuários, projetos, tickets, arquivos e configurações são isolados por workspace. IDs de outro workspace retornam como não encontrados." },
      { heading: "Times", body: "Use papéis de time — lead, maintainer, developer, support e member — para representar responsabilidade operacional dentro de cada projeto." },
    ],
  },
  {
    id: "security", title: "Segurança e administração", description: "Cookies, segredos, auditoria e operação", icon: LockKeyIcon,
    content: [
      { heading: "Sessão", body: "A autenticação usa cookies HttpOnly e SameSite. Em produção, habilite AUTH_COOKIE_SECURE e HTTPS. Tokens de confirmação, redefinição e refresh são armazenados apenas como hash." },
      { heading: "Segredos", body: "Nunca coloque JWT_SECRET, APP_ENCRYPTION_SECRET, RESEND_API_KEY ou tokens SCM no Git. Rotacione imediatamente qualquer segredo exposto." },
      { heading: "Auditoria", body: "Mudanças importantes de work items, permissões, tempo e status geram histórico. Logs de servidor usam códigos estáveis e não devolvem stack traces ao cliente." },
    ],
  },
  {
    id: "shortcuts", title: "Atalhos e produtividade", description: "Navegação rápida e busca", icon: KeyboardIcon,
    content: [
      { heading: "Atalhos", body: "Ctrl/Cmd + K abre a busca global. Ctrl/Cmd + B recolhe ou expande a navegação. Use Tab e Enter para navegar sem mouse." },
      { heading: "Busca", body: "Pesquise por título, descrição ou código SF-123. Dentro do board, a busca respeita projeto, time, sprint e filtros selecionados." },
    ],
  },
  {
    id: "api", title: "API e automação", description: "Contratos e desenvolvimento", icon: CodeIcon,
    content: [
      { heading: "OpenAPI", body: "A especificação de runtime está em /v3/api-docs e a interface Swagger em /swagger-ui. Por segurança, o Swagger é restrito conforme a configuração do servidor." },
      { heading: "Regras para integrações", body: "Use Bearer token para clientes não-browser, Idempotency-Key em escritas repetíveis, paginação e filtros para coleções grandes. Nunca confie em IDs sem autorização no nível do objeto." },
      { heading: "Mapa para IA", body: "Desenvolvedores e agentes devem começar em docs/ai/README.md. ENDPOINT_INDEX.md e FILE_INDEX.md localizam contratos e arquivos sem varrer o repositório inteiro." },
    ],
  },
  {
    id: "troubleshooting", title: "Solução de problemas", description: "Diagnóstico rápido do ambiente", icon: GearSixIcon,
    content: [
      { heading: "Serviço não atualizou", body: "Recrie pelo nome do Compose: web, auth-service, ticket-service ou notification-service. Um build isolado não substitui o container em execução." },
      { heading: "Cadastro ou e-mail", body: "Confirme RabbitMQ e notification-service saudáveis, depois verifique as variáveis RESEND_API_KEY e RESEND_FROM_EMAIL. O auth-service publica a mensagem; o notification-service envia." },
      { heading: "Sessão expirou após atualização", body: "Mudanças de segurança que rotacionam ou passam a hashear refresh tokens podem exigir um novo login. Limpe apenas cookies do site; não remova volumes do banco." },
    ],
  },
];

export default function ProductDocs() {
  const [query, setQuery] = useState("");
  const [params] = useSearchParams();
  const [active, setActive] = useState(params.get("s") ?? "getting-started");
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR");
    if (!normalized) return sections;
    return sections.filter((section) => [section.title, section.description, ...section.content.flatMap((item) => [item.heading, item.body, item.code ?? "", ...(item.steps ?? [])])].join(" ").toLocaleLowerCase("pt-BR").includes(normalized));
  }, [query]);
  const selected = visible.find((section) => section.id === active) ?? visible[0];

  return <div className="sf-page animate-fade-in">
    <div className="sf-page-header"><div><p className="sf-eyebrow">Ajuda e aprendizado</p><h1 className="mt-1 text-2xl font-semibold md:text-3xl">Documentação do SisFlow</h1><p className="mt-1 text-sm text-muted-foreground">Da primeira configuração ao deploy, em um único lugar.</p></div><Badge variant="secondary" className="w-fit"><CheckCircleIcon className="mr-1.5 h-3.5 w-3.5 text-success" />Documentação integrada</Badge></div>
    <div className="relative"><MagnifyingGlassIcon className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar configuração, board, SLA, deploy…" className="h-10 bg-card pl-9" /></div>
    {visible.length === 0 ? <div className="sf-panel grid min-h-72 place-items-center p-8 text-center"><div><MagnifyingGlassIcon className="mx-auto h-8 w-8 text-muted-foreground/50" /><h2 className="mt-3 font-semibold">Nenhum tópico encontrado</h2><p className="mt-1 text-sm text-muted-foreground">Tente uma palavra mais geral.</p></div></div> :
    <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="sf-panel h-fit p-2 lg:sticky lg:top-20">{visible.map((section) => <button key={section.id} onClick={() => setActive(section.id)} className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors ${selected?.id === section.id ? "bg-accent text-accent-foreground" : "hover:bg-secondary"}`}><section.icon className="h-4 w-4 shrink-0" /><span className="min-w-0"><span className="block text-sm font-semibold">{section.title}</span><span className="block truncate text-[11px] text-muted-foreground">{section.description}</span></span><CaretRightIcon className="ml-auto h-3.5 w-3.5" /></button>)}</aside>
      {selected && <article className="sf-panel overflow-hidden"><header className="border-b bg-secondary/35 p-5 md:p-6"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary"><selected.icon className="h-5 w-5" /></span><div><h2 className="text-xl font-semibold">{selected.title}</h2><p className="text-sm text-muted-foreground">{selected.description}</p></div></div></header><div className="divide-y">{selected.content.map((item) => <section key={item.heading} className="p-5 md:p-6"><h3 className="text-base font-semibold">{item.heading}</h3><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{item.body}</p>{item.code && <pre className="mt-3 max-w-3xl overflow-x-auto rounded-md border bg-secondary/50 p-3 font-mono text-xs leading-5">{item.code}</pre>}{item.steps && <ol className="mt-4 space-y-2">{item.steps.map((step, index) => <li key={step} className="flex gap-3 text-sm"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">{index + 1}</span><span className="pt-0.5">{step}</span></li>)}</ol>}{item.link && <Link to={item.link.to} className="mt-4 inline-flex items-center text-sm font-semibold text-primary hover:underline">{item.link.label}<CaretRightIcon className="ml-1 h-4 w-4" /></Link>}</section>)}</div></article>}
    </div>}
  </div>;
}
