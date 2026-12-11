# ArchiVerse 3D

<p align="center">
  <strong>Imagine. Construa. Explore.</strong><br />
  Editor web para criação de plantas residenciais em 2D e visualização da estrutura em 3D.
</p>

<p align="center">
  <img src="docs/assets/archiverse-editor-multiplos-comodos.webp" alt="Planta residencial com múltiplos cômodos no editor 2D e visualização 3D" width="100%" />
</p>

> **Status:** projeto em desenvolvimento. O foco atual é consolidar o fluxo de edição 2D, análise geométrica, geração 3D e persistência de projetos.

## Visão geral

O **ArchiVerse 3D** é uma aplicação web experimental para desenhar plantas residenciais, organizar cômodos e acompanhar a conversão da planta em uma representação tridimensional diretamente no navegador.

A ideia central é manter uma única representação geométrica estruturada, independente da interface de desenho e da biblioteca de renderização. Assim, as mesmas informações podem alimentar o editor 2D, o visualizador 3D, os cálculos de área, a validação e, futuramente, a documentação do projeto.

O objetivo do MVP é validar uma jornada essencial: **criar uma planta, gerar o modelo 3D, editar o resultado e salvar o projeto**.

## Demonstração

O editor apresenta a planta baixa e sua representação tridimensional lado a lado. As imagens abaixo mostram o estado atual da aplicação.

<details>
  <summary>Ver tela de um cômodo</summary>
  <p>
    <img src="docs/assets/archiverse-editor-planta-inicial.webp" alt="Editor com um cômodo retangular e visualização 3D" width="100%" />
  </p>
</details>

<details>
  <summary>Ver interação de desenho de parede</summary>
  <p>
    <img src="docs/assets/archiverse-editor-parede-em-edicao.webp" alt="Prévia de uma parede durante a edição da planta 2D" width="100%" />
  </p>
</details>

## Funcionalidades implementadas

### Editor de plantas 2D

- Desenho de paredes por pontos no canvas.
- Grade visual, encaixe na grade e conexão com extremidades próximas.
- Criação de cômodos retangulares por largura e profundidade.
- Inserção de portas e janelas em paredes existentes.
- Remoção de paredes e aberturas.
- Desfazer a última operação.
- Exibição de dimensões das paredes e área útil calculada dos cômodos.

### Visualização 3D

- Geração de paredes e pisos a partir da geometria analisada.
- Aberturas de portas e janelas representadas na geometria das paredes.
- Câmera orbital para inspecionar o modelo.
- Opção de exibir ou ocultar o teto.

### Geometry Engine compartilhado

O pacote **@archiverse/geometry**, localizado em **packages/geometry**, concentra as regras geométricas utilizadas pelo frontend e pelo backend.

Atualmente, o motor contempla:

- Modelo de planta com paredes, aberturas, coordenadas e medidas em metros.
- Construção de um grafo planar a partir dos segmentos de parede.
- Divisão de paredes em cruzamentos e junções em T.
- Identificação de faces fechadas que representam cômodos.
- Cálculo de áreas internas e centróides.
- Tratamento de junções de paredes com cantos esquadrejados e chanfros em situações limite.
- Geração dos sólidos 3D das paredes, segmentados para preservar vãos, peitoris e vergas.
- Validação de aberturas fora da parede, sobrepostas, próximas a junções ou incompatíveis com a altura disponível.
- Testes automatizados para vetores, áreas, cômodos, interseções, aberturas, validação e edição.

### Projetos e persistência

- Cadastro, login e autenticação com JWT.
- Criação, listagem, renomeação, duplicação e exclusão de projetos.
- Salvamento automático dos projetos autenticados na API.
- Criação de versões manuais e automáticas.
- Consulta do histórico e restauração de versões.
- Modo de edição sem conta, com persistência local no navegador (localStorage).

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Editor 2D | Canvas 2D API |
| Renderização 3D | Three.js, React Three Fiber, Drei |
| Backend | Node.js, Express, TypeScript |
| API e autenticação | REST, JWT, Zod, bcryptjs |
| Banco de dados | PostgreSQL, Prisma ORM |
| Pacote geométrico | TypeScript, Zod |
| Testes | Vitest |
| Ambiente de banco opcional | Docker Compose |

## Arquitetura

O repositório separa a interface, a API e o motor geométrico. O pacote de geometria é compartilhado por frontend e backend, evitando manter duas implementações diferentes das mesmas regras.

    archiverse-3d/
    ├── frontend/
    │   └── src/
    │       ├── modules/
    │       │   ├── editor-2d/
    │       │   ├── viewer-3d/
    │       │   └── projects/
    │       ├── services/
    │       └── state/
    ├── backend/
    │   ├── prisma/
    │   └── src/
    │       ├── middleware/
    │       ├── routes/
    │       └── projectService.ts
    ├── packages/
    │   └── geometry/
    │       ├── src/
    │       └── test/
    ├── docs/
    └── docker-compose.yml

### Decisões de modelagem

A planta é armazenada como um documento JSON estruturado e validado pelo pacote geométrico. O banco mantém atualmente as entidades **User**, **Project** e **ProjectVersion**.

Cômodos, áreas e resultados de análise são derivados da planta e calculados pelo Geometry Engine, em vez de serem persistidos como cópias independentes. O formato salvo não depende do canvas nem da estrutura interna do Three.js.

Mais detalhes estão em [docs/DECISIONS.md](docs/DECISIONS.md).

## Executar localmente

### Pré-requisitos

- Node.js e npm.
- PostgreSQL disponível localmente **ou** Docker com Docker Compose.
- Git.

### 1. Clonar o repositório

    git clone https://github.com/eu-waliston/archiverse-3d.git
    cd archiverse-3d

### 2. Instalar as dependências

O frontend, o backend e o pacote Geometry possuem instalações independentes. Instale as dependências em cada diretório:

    cd packages/geometry
    npm install

    cd ../../backend
    npm install

    cd ../frontend
    npm install

O frontend e o backend consomem o pacote interno por meio de uma dependência local (file:../packages/geometry).

### 3. Configurar o banco de dados

**Opção A — PostgreSQL local**

Crie o banco e o usuário usados pelo projeto. Depois, configure a URL de conexão em backend/.env.

**Opção B — Docker Compose**

Na raiz do repositório, execute:

    docker compose up -d db

O serviço utiliza PostgreSQL 16 e expõe a porta 5432. Caso já exista um PostgreSQL local ocupando essa porta, utilize apenas uma das opções.

### 4. Configurar as variáveis de ambiente

No backend:

    cd backend
    cp .env.example .env

Edite backend/.env com os dados do seu PostgreSQL e gere um segredo JWT próprio. O arquivo de exemplo contém:

    DATABASE_URL="postgresql://archiverse:archiverse@localhost:5432/archiverse?schema=public"
    JWT_SECRET="substitua-por-um-segredo-longo-e-aleatorio"
    PORT=3001
    CORS_ORIGIN="http://localhost:5173"

No frontend:

    cd ../frontend
    cp .env.example .env

A variável de API utilizada no ambiente local é:

    VITE_API_URL=http://localhost:3001

### 5. Aplicar as migrações

Com o banco disponível, execute no diretório backend:

    npm run db:migrate

### 6. Iniciar a aplicação

Inicie o backend em um terminal:

    cd backend
    npm run dev

Inicie o frontend em outro terminal:

    cd frontend
    npm run dev

A aplicação ficará disponível em:

- Frontend: http://localhost:5173
- Backend: http://localhost:3001

## Comandos úteis

| Diretório | Comando | Finalidade |
| --- | --- | --- |
| packages/geometry | npm test | Executar os testes do motor geométrico |
| packages/geometry | npm run typecheck | Verificar os tipos do pacote Geometry |
| backend | npm run dev | Iniciar a API em modo de desenvolvimento |
| backend | npm run db:migrate | Criar e aplicar migrações em desenvolvimento |
| backend | npm run db:deploy | Aplicar migrações existentes |
| backend | npm run typecheck | Verificar os tipos do backend |
| frontend | npm run dev | Iniciar o Vite |
| frontend | npm run typecheck | Verificar os tipos do frontend |
| frontend | npm run build | Gerar a versão de produção do frontend |

## Roadmap

A evolução segue as etapas previstas no plano de projeto:

- [x] Fundação: autenticação, estrutura inicial, banco e gerenciamento básico de projetos.
- [x] Editor 2D: paredes, portas, janelas, cômodos, medidas e ação de desfazer.
- [x] Geometry Engine: representação geométrica comum, análise de cômodos, áreas, aberturas e validações.
- [x] Visualização 3D inicial: geração de paredes e pisos, câmera orbital e opção de teto.
- [x] Persistência inicial: projetos, salvamento automático, histórico e restauração de versões.
- [ ] Personalização: materiais, cores, texturas e biblioteca de móveis e objetos.
- [ ] Documentação: exportação de plantas, imagens e relatórios preliminares em PDF.
- [ ] Simulação: estimativas de materiais e orçamento preliminar configurável.
- [ ] Inteligência artificial: sugestões conceituais de distribuição e alternativas de layout.
- [ ] Produção: otimização, acessibilidade, segurança, monitoramento e publicação.

Os itens concluídos indicam capacidades presentes na versão atual, não significam que todas as etapas de produção estejam finalizadas.

## Escopo e responsabilidade

O ArchiVerse 3D tem como finalidade apoiar estudos preliminares, visualização e planejamento conceitual de espaços residenciais.

As representações e medidas produzidas pela aplicação **não substituem projetos arquitetônicos ou estruturais executivos**, análise de profissionais habilitados, verificação de normas técnicas ou aprovações legais. Dimensionamento, segurança, acessibilidade e responsabilidade técnica exigem avaliação profissional.

## Referências de produto

Estas ferramentas são referências de estudo para experiência, fluxo e funcionalidades. O objetivo é aprender com padrões de uso, sem copiar interfaces ou ativos protegidos.

- [Floorplanner](https://floorplanner.com/) — editor de plantas e visualização 3D.
- [Planner 5D](https://planner5d.com/) — planejamento visual e design de interiores.
- [Sweet Home 3D](https://www.sweethome3d.com/) — modelagem de ambientes residenciais.

---

<p align="center">
  Desenvolvido por <a href="https://github.com/eu-waliston">Waliston Euripedes</a>
</p>
