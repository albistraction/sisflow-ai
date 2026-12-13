package io.snortexware.sisflow.kb;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.ai.AgentWorkflow;
import io.snortexware.sisflow.ai.AgentWorkflowRepository;
import io.snortexware.sisflow.ai.WorkflowDefinition;
import io.snortexware.sisflow.ai.WorkflowDefinition.Step;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Built-in pipelines of the knowledge base, installed on demand (the regular templates are only seeded for a tenant
 * with no workflows). They rely on the sisflow MCP tools (sisflow_kb_*) and on the runner's sisflow-agent CLI.
 */
@Service
public class KbWorkflows {
    public static final String BOOTSTRAP = "KB · Documentar projeto do zero";
    public static final String ADAPTER = "KB · Criar adaptador de schema";
    public static final String UPDATE = "KB · Atualizar documentação";
    public static final String BOOTSTRAP_APP = "KB · Documentar projeto do zero (só no SisFlow)";

    private final AgentWorkflowRepository workflows;
    private final ObjectMapper mapper;

    public KbWorkflows(AgentWorkflowRepository workflows, ObjectMapper mapper) {
        this.workflows = workflows;
        this.mapper = mapper;
    }

    @Transactional
    public KbDtos.InstallResult install(UUID tenantId, UUID userId) {
        List<String> created = new ArrayList<>(), existing = new ArrayList<>();
        List<AgentWorkflow> current = workflows.findByTenantIdOrderByNameAsc(tenantId);
        for (WorkflowDefinition.Template t : templates()) {
            if (current.stream().anyMatch(w -> w.getName().equalsIgnoreCase(t.name()))) { existing.add(t.name()); continue; }
            try {
                workflows.save(AgentWorkflow.builder().tenantId(tenantId).name(t.name()).description(t.description())
                        .steps(mapper.writeValueAsString(t.steps())).permissionMode(t.permissionMode()).allowedTools(t.allowedTools())
                        .branchPattern("kb/{key}-{slug}").isDefault(false).sisflowMcp(true).useWorktree(true).createdBy(userId).build());
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
            created.add(t.name());
        }
        return new KbDtos.InstallResult(created, existing);
    }

    private static Step agent(String name, String prompt, int timeout) {
        return new Step("AGENT", name, prompt, null, null, null, null, null, null, null, null, null, timeout, null, null, null);
    }

    private static Step state(String name, String value) {
        return new Step("SET_STATE", name, null, null, null, value, null, null, null, null, null, true, null, null, null, null);
    }

    private static Step comment(String name, String message) {
        return new Step("COMMENT", name, null, null, message, null, null, null, null, null, null, true, null, null, null, null);
    }

    private static Step approval(String message) {
        return new Step("APPROVAL", "Aguardar revisão", null, null, message, null, null, null, null, null, null, null, null, null, null, null);
    }

    private static final Step COMMIT = new Step("GIT_COMMIT", "Commit", null, null, "{key}: documentação ({title})", null, null, null, null, null, null, null, null, null, null, null);
    private static final Step PUSH = new Step("GIT_PUSH", "Push da branch", null, null, null, null, null, null, null, null, null, null, null, null, null, null);
    private static final Step PR = new Step("OPEN_PR", "Abrir pull request", null, null, "{summary}", null, true, null, null, null, null, null, null, null, null, null);

    static final String RULES = """
            Regras da base de conhecimento (valem para todos os passos):
            - Trabalhe só com este repositório e com as ferramentas sisflow_kb_*. Não leia outros projetos, pastas ou repositórios da máquina (podem ser de outros clientes).
            - O padrão de escrita vem do modelo do projeto: chame sisflow_kb_template e siga as seções, o frontmatter e as regras dele. Os exemplos do modelo mostram o tom.
            - A documentação fica no repositório, na pasta informada por sisflow_kb_template (padrão docs/kb). Escreva os arquivos .md ali; o SisFlow espelha a main.
            - Antes de escrever, procure o que já existe: sisflow_kb_search e a pasta da KB. Atualize em vez de duplicar.
            - Comece pelo negócio, explique para quem não conhece o código; código é referência (arquivo:linha dentro de <details>), nunca o texto principal.
            - Não invente. O que for dedução não confirmada é marcado como suposição; o que não descobrir vai em "Perguntas em aberto", dizendo onde procurou.
            - Nunca copie segredos, senhas, tokens ou dados de clientes para a documentação.
            - Ao terminar um passo, rode sisflow_kb_check e corrija o que ele apontar.
            """;

    static final String DISCOVER = """
            Passo 1 de 5: descobrir e assimilar a documentação que o projeto já tem.

            1. Chame sisflow_kb_template para ler o modelo (tipos de documento, seções, regras e exemplos) e a pasta da KB.
            2. Levante toda a documentação existente: README*, docs/, wiki, ADRs, CLAUDE.md/AGENTS.md, OpenAPI/Swagger, comentários de cabeçalho relevantes, diagramas.
            3. Crie a estrutura da KB conforme o modelo, sem apagar nem mover a doc existente:
               - README.md (visão geral) com o que já se sabe do produto, linkando a doc existente;
               - glossary.md com termos de negócio e abreviações de nomes que aparecem no código e no banco;
               - modules/<modulo>.md, um por área do sistema, com "covers" (globs do código de cada módulo).
            4. Crie .sisflow/kb.yml (se não existir), no formato que sisflow_kb_template mostra (ou part=config), com: template, root da KB, os módulos e seus covers, e as fontes do banco que encontrar (migrations, ORM, DDL, dicionário próprio).
            5. Resuma em até 15 linhas: o que existia, o que foi criado e as lacunas.
            """;

    static final String DATABASE = """
            Passo 2 de 5: mapa do banco de dados.

            Descubra como o schema é definido (veja .sisflow/kb.yml e o código): migrations (Flyway, Liquibase, EF, Prisma, Rails, Alembic...), entidades ORM (JPA/Hibernate, EF...), DDL versionado ou um formato próprio.
            1. Produza o schema canônico em .sisflow/kb/schema/<banco>.json seguindo sisflow.kb.schema/1 (chame sisflow_kb_template com part=schema-spec para ver a especificação):
               - fonte de mercado: escreva um extrator pequeno e determinístico em .sisflow/kb/adapters/<nome>/extract.mjs (Node, sem dependências) e rode-o;
               - formato próprio grande (XML/JSON/YAML): use sisflow_kb_profile para entender o formato sem ler os arquivos inteiros, e escreva o extrator em streaming;
               - sem fonte no repositório: registre isso em "Perguntas em aberto" do README e pule para o próximo passo.
            2. Valide com `sisflow-agent kb validate <arquivo>` e, se houver DDL real, compare com `sisflow-agent kb compare <schema.json> <ddl.sql>`.
            3. Envie com sisflow_kb_upload_schema e traga os documentos gerados para o repositório com sisflow_kb_pull.
            4. Nos documentos de tabela, escreva "Em uma frase" (o que uma linha representa) para as tabelas principais, fora do bloco kb:gen.
            """;

    static final String INVENTORY = """
            Passo 3 de 5: inventário de fluxos.

            1. Levante TODOS os pontos de entrada do sistema: rotas HTTP/endpoints, telas, jobs/agendamentos, consumidores de fila, triggers e procedures chamadas por fora, comandos de CLI, integrações que recebem arquivos.
            2. Agrupe os pontos de entrada em fluxos de negócio (ex.: "Emissão de nota fiscal" = botão Faturar + job noturno + reenvio).
            3. Escreva docs/kb/_inventario.md (ou na pasta da KB): uma tabela por módulo com fluxo, pontos de entrada (arquivo:linha), prioridade sugerida (alta/média/baixa) e se já existe doc.
            4. O resumo deste passo é a lista de fluxos, por módulo, com a prioridade: ela vai para o card para alguém revisar antes da documentação detalhada.
            """;

    static final String FLOWS = """
            Passo 4 de 5: documentar os fluxos de ponta a ponta.

            Leia docs/kb/_inventario.md e os comentários/respostas do card (a pessoa pode ter mudado prioridades). Para cada fluxo, começando pelos de prioridade alta:
            1. Siga o caminho real no código do ponto de entrada até a última saída: validações, regras, chamadas, tabelas lidas e gravadas, eventos, integrações, e-mails, arquivos.
            2. Escreva flows/<id>.md seguindo o tipo "flow" do modelo: Em uma frase; Entrada/Saída/Dispara por; diagrama de sequência Mermaid; Linha do tempo com passos numerados (cada um com o que acontece e por quê, Entra/Lê/Grava/Sai, o que dá errado e o código em <details>); Caminhos alternativos; Efeitos colaterais; Perguntas em aberto.
            3. Linke as tabelas para os documentos do banco e preencha a seção "Quem usa" das tabelas tocadas (fora do bloco kb:gen).
            4. Atualize o módulo (tabela de fluxos) e o glossário.
            5. Decisões de negócio que o código revela ("por que é assim") viram decisions/<id>.md.
            Se o tempo acabar, priorize profundidade nos fluxos principais em vez de cobrir tudo raso, e liste os restantes no README como pendentes.
            """;

    static final String REVIEW = """
            Passo 5 de 5: revisar e fechar.

            1. Rode sisflow_kb_check e corrija tudo o que ele apontar (seções obrigatórias, frontmatter, links quebrados).
            2. Rode sisflow_kb_index para gerar o INDEX.md da KB.
            3. Releia o README.md: ele precisa responder o que é o sistema, quais os módulos e por onde começar, com links.
            4. Resumo final (vai na descrição do PR): o que foi documentado, cobertura (fluxos documentados / inventariados), tabelas descritas, perguntas em aberto mais importantes.
            """;

    /** Only-SisFlow variant: the KB folder of the working copy is a draft; nothing goes to Git. */
    static final String APP_ONLY = """
            Esta esteira documenta só na base de conhecimento do SisFlow: NÃO faça commit, push nem pull request, e não altere código.
            Escreva os documentos na pasta da KB desta cópia de trabalho (ela é só o rascunho; o passo final publica no SisFlow com sisflow_kb_publish).
            Onde os passos falam em sisflow_kb_pull, use-o mesmo assim: ele traz para a pasta os documentos do banco já gerados no SisFlow, para você completar.
            """;

    static final String PUBLISH = """
            Passo final: publicar no SisFlow.

            1. Rode sisflow_kb_check e sisflow_kb_index de novo se mudou algo depois do passo anterior.
            2. Chame sisflow_kb_publish. Se ele listar documentos não sobrescritos, leia a versão do SisFlow com sisflow_kb_read, junte as mudanças e grave com sisflow_kb_write.
            3. Resumo final: o que foi documentado, cobertura (fluxos documentados / inventariados), tabelas descritas, perguntas em aberto mais importantes, e quantos documentos foram publicados.
            """;

    static final String ADAPTER_PROMPT = """
            Crie um adaptador de schema para o formato descrito na receita deste card.

            A receita (sisflow.kb.recipe/1) está na descrição do card ou em .sisflow/kb/receitas/*.yml. Ela diz: inputs (arquivos de entrada), context (o que explica o formato, como o projeto gerador; outros repositórios aparecem liberados pelo passo "Liberar pasta"), truth (com o que comparar) e rules (regras já conhecidas, que têm precedência).

            1. Perfil: sisflow_kb_profile nos inputs. NÃO leia os arquivos de entrada inteiros: leia só os trechos que o perfil apontar ([arquivo:linha]). As "possíveis referências" mostram as relações do formato.
            2. Semântica: estude o contexto (o gerador é a especificação real: como cada elemento vira tabela, coluna, tipo, chave, default, restrição).
            3. Extrator: escreva .sisflow/kb/adapters/<id-da-receita>/extract.mjs (Node 20, sem dependências, leitura em streaming para arquivos grandes, respeitando o encoding declarado) que gera o schema canônico sisflow.kb.schema/1 (sisflow_kb_template part=schema-spec). Ele recebe os inputs e grava .sisflow/kb/schema/<banco>.json. Escreva também adapter.yml ao lado: id, versão, receita, comando.
               - Descreva o banco como ele é (tipo físico, nome físico, default como o banco vê); o que é só da fonte vai em x-<formato>.
               - Preencha origin (arquivo:linha) sempre que possível. Saída determinística.
            4. Valide: `sisflow-agent kb validate .sisflow/kb/schema/<banco>.json`.
            5. Compare com a verdade (truth): gere o DDL real (rode o comando da receita, ou use o arquivo) e rode `sisflow-agent kb compare <schema.json> <ddl.sql>`. Itere até as tabelas, colunas, tipos, nulos e FKs baterem, ou até restarem só divergências explicadas.
            6. Envie com sisflow_kb_upload_schema e traga os documentos gerados com sisflow_kb_pull.
            7. Resumo: como o formato funciona (para a próxima pessoa), o relatório da comparação, o que ficou divergente e por quê.
            """;

    static final String UPDATE_PROMPT = """
            Atualize a base de conhecimento para refletir as mudanças desta branch.

            1. Veja o que mudou: git diff da branch base até aqui (e o card, que diz o porquê).
            2. Descubra os documentos afetados: módulos cujo "covers" casa com os arquivos alterados (.sisflow/kb.yml e frontmatter dos módulos), fluxos que citam esses arquivos, tabelas de migrations/entidades alteradas.
            3. Atualize só esses documentos, mantendo o que pessoas escreveram (não reescreva seções inteiras sem motivo). Acrescente uma linha no Histórico do módulo com data, o que mudou e o card.
            4. Se a mudança cria ou altera uma regra de negócio, documente no fluxo; se foi uma decisão, crie decisions/<id>.md.
            5. Se o schema do banco mudou e o projeto tem adaptador (.sisflow/kb/adapters), rode-o, valide, envie com sisflow_kb_upload_schema e traga os docs com sisflow_kb_pull.
            6. sisflow_kb_check e sisflow_kb_index. Resumo: documentos atualizados e por quê. Se nada da documentação precisa mudar, diga isso e não altere arquivos.
            """;

    public static List<WorkflowDefinition.Template> templates() {
        String tools = WorkflowDefinition.DEFAULT_ALLOWED_TOOLS;
        Step active = state("Mover card para em andamento", "{active}");
        Step review = state("Mover card para revisão", "{review}");
        Step done = comment("Comentar no card", "📚 Documentação atualizada pela esteira: {prUrl}\n\n{summary}");
        return List.of(
                new WorkflowDefinition.Template(BOOTSTRAP,
                        "Ponta pé inicial: assimila a doc existente, mapeia o banco, inventaria os fluxos (com revisão no card) e documenta cada fluxo de ponta a ponta no padrão do modelo. Abre PR com a KB.",
                        false, "acceptEdits", tools, List.of(active,
                        agent("Descobrir e assimilar", RULES + "\n" + DISCOVER, 60),
                        agent("Mapa do banco", RULES + "\n" + DATABASE, 90),
                        agent("Inventário de fluxos", RULES + "\n" + INVENTORY, 60),
                        comment("Publicar inventário no card", "📚 Inventário de fluxos para revisão (responda no card se quiser mudar prioridades):\n\n{summary}"),
                        approval("Revise o inventário de fluxos no card e aprove para documentar"),
                        agent("Documentar fluxos", RULES + "\n" + FLOWS, 240),
                        agent("Revisar e indexar", RULES + "\n" + REVIEW, 45),
                        COMMIT, PUSH, PR, done, review)),
                new WorkflowDefinition.Template(BOOTSTRAP_APP,
                        "Mesmo trabalho do \"Documentar projeto do zero\", sem pull request: os documentos vão direto para a base de conhecimento do SisFlow. Rode sem card, pelo projeto (Base de conhecimento → Rodar esteira).",
                        false, "acceptEdits", tools, List.of(
                        agent("Descobrir e assimilar", RULES + "\n" + APP_ONLY + "\n" + DISCOVER, 60),
                        agent("Mapa do banco", RULES + "\n" + APP_ONLY + "\n" + DATABASE, 90),
                        agent("Inventário de fluxos", RULES + "\n" + APP_ONLY + "\n" + INVENTORY, 60),
                        comment("Publicar inventário", "📚 Inventário de fluxos para revisão:\n\n{summary}"),
                        approval("Revise o inventário de fluxos (no log do run ou no card) e aprove para documentar"),
                        agent("Documentar fluxos", RULES + "\n" + APP_ONLY + "\n" + FLOWS, 240),
                        agent("Revisar e indexar", RULES + "\n" + APP_ONLY + "\n" + REVIEW.replace("(vai na descrição do PR)", "(vai no log do run)"), 45),
                        agent("Publicar no SisFlow", RULES + "\n" + APP_ONLY + "\n" + PUBLISH, 30))),
                new WorkflowDefinition.Template(ADAPTER,
                        "Lê a receita do card, perfila o formato, estuda o projeto que o explica, escreve o extrator, compara com o DDL real até bater e envia o schema. Para dicionários e formatos próprios de banco.",
                        false, "acceptEdits", tools, List.of(active,
                        agent("Criar e validar o adaptador", RULES + "\n" + ADAPTER_PROMPT, 180),
                        COMMIT, PUSH, PR, done, review)),
                new WorkflowDefinition.Template(UPDATE,
                        "Atualiza só os documentos afetados pela mudança da branch (módulos, fluxos, tabelas, decisões) e abre PR. Use depois de uma demanda, ou como etapa opcional ao fim de outra esteira.",
                        false, "acceptEdits", tools, List.of(
                        agent("Atualizar documentação", RULES + "\n" + UPDATE_PROMPT, 60),
                        COMMIT, PUSH, PR, done))
        );
    }
}
