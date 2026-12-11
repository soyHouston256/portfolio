/**
 * Interactive diagrams for the post "mlops-de-punta-a-punta".
 * Only generic service names and patterns: no account IDs, ARNs, endpoints or data.
 */
import type { FlowSpec, FlowStep } from "@/components/blog/flow/types";

/* ------------------------------------------------------------------ */
/* a) Pull request -> trunk -> release-please -> SemVer -> CD          */
/* ------------------------------------------------------------------ */
export const prFlow: FlowSpec = {
	id: "pr-flow",
	title: "git: de una rama a una release",
	caption: "Trunk-based + Conventional Commits + release-please. Dale play o avanza paso a paso.",
	nodes: [
		{
			id: "branch",
			label: "Rama corta",
			sub: "feat/canary-hook",
			c: 0,
			r: 0,
			m: [0, 0],
			kind: "actor",
			detail:
				"Ramas de vida corta (horas o pocos días) que salen de <code>master</code>. Nada de <code>develop</code> ni <code>release/*</code>: menos merges, menos conflictos.",
		},
		{
			id: "pr",
			label: "Pull Request",
			sub: "feat: hook prewarm",
			c: 1,
			r: 0,
			m: [0, 1],
			detail:
				"El título del PR debe seguir Conventional Commits (<code>feat:</code>, <code>fix:</code>, <code>docs:</code>…). Un workflow lo valida y otro pone etiquetas. Como se hace <em>squash merge</em>, ese título se vuelve el commit en master.",
		},
		{
			id: "ci",
			label: "CI",
			sub: "ruff·pytest·cfn-lint",
			c: 2,
			r: 0,
			m: [0, 2],
			kind: "gate",
			detail:
				"Lint de Python (ruff), tests con cobertura (pytest), <code>cfn-lint</code> de las plantillas, <code>actionlint</code> de los workflows, <code>shellcheck</code> y build de las dos imágenes Docker sin publicarlas. Un job final <code>ci-ok</code> es el único check requerido.",
		},
		{
			id: "master",
			label: "master",
			sub: "trunk desplegable",
			c: 3,
			r: 0,
			m: [0, 3],
			kind: "store",
			detail:
				"Un único tronco protegido: solo entra código por PR con CI verde. Cada push a master dispara dos cosas: el CD y release-please.",
		},
		{
			id: "cd",
			label: "Workflow CD",
			sub: "cd.yml",
			c: 4,
			r: 0,
			m: [0, 4],
			detail:
				"Construye las imágenes con el SHA del commit como tag, despliega CloudFormation y corre un smoke test. Ignora cambios solo de docs (<code>paths-ignore</code>).",
		},
		{
			id: "aws",
			label: "AWS (prod)",
			sub: "online + batch",
			c: 4,
			r: 1,
			m: [0, 5],
			detail:
				"Los stacks <code>online</code> y <code>batch</code> se actualizan con la imagen nueva. El online entra con canary (ver más abajo).",
		},
		{
			id: "rp",
			label: "release-please",
			sub: "lee los commits",
			c: 3,
			r: 1,
			m: [1, 3],
			detail:
				"Lee los commits desde el último tag: <code>feat</code> sube MINOR, <code>fix</code>/<code>perf</code> sube PATCH y <code>!</code> o <code>BREAKING CHANGE</code> sube MAJOR. Corre con el token de una GitHub App para que su PR también dispare CI.",
		},
		{
			id: "relpr",
			label: "PR de release",
			sub: "chore: release 1.3.0",
			c: 2,
			r: 1,
			m: [1, 4],
			detail:
				"Un PR vivo que se actualiza en cada push: trae el <code>CHANGELOG.md</code> y la versión en <code>pyproject.toml</code>. Mergearlo es una decisión humana: “esto ya es una versión”.",
		},
		{
			id: "tag",
			label: "Tag + Release",
			sub: "v1.3.0",
			c: 1,
			r: 1,
			m: [1, 5],
			kind: "store",
			detail:
				"Al mergear el PR de release se crea el tag SemVer y el GitHub Release con las notas generadas. El proyecto pasó de v1.0.0 a v1.3.0 sin escribir un changelog a mano.",
		},
	],
	edges: [
		{ from: "branch", to: "pr", label: "push" },
		{ from: "pr", to: "ci", label: "checks" },
		{ from: "ci", to: "master", label: "merge" },
		{ from: "master", to: "cd", label: "push" },
		{ from: "cd", to: "aws", label: "deploy" },
		{ from: "master", to: "rp", label: "commits" },
		{ from: "rp", to: "relpr", label: "abre PR" },
		{ from: "relpr", to: "master", label: "release", kind: "control", sides: ["t", "b"] },
		{ from: "relpr", to: "tag", label: "crea" },
	],
	scenarios: [
		{
			id: "main",
			label: "Flujo",
			steps: [
				{
					title: "Rama corta desde master",
					text: "Todo empieza en una rama de vida corta. El trunk (<code>master</code>) siempre está desplegable.",
					focus: ["branch", "master"],
				},
				{
					title: "Abres un PR con título Conventional Commits",
					text: "El título <code>feat: hook de precalentamiento</code> no es decorativo: al hacer squash merge se convierte en el commit que release-please va a leer.",
					focus: ["pr"],
					packets: [{ from: "branch", to: "pr", label: "feat: …" }],
				},
				{
					title: "CI: lint + tests + IaC",
					text: "ruff, pytest con cobertura, cfn-lint, actionlint, shellcheck y build de imágenes. Si algo falla, el PR no se puede mergear.",
					focus: ["ci"],
					packets: [{ from: "pr", to: "ci", label: "lint + tests" }],
					states: { ci: "ok" },
					badges: { ci: "✓ ci-ok" },
				},
				{
					title: "Merge a master (trunk-based)",
					text: "Squash merge: un PR, un commit limpio en el tronco.",
					focus: ["master"],
					packets: [{ from: "ci", to: "master", label: "squash" }],
				},
				{
					title: "Cada push a master dispara el CD",
					text: "El CD construye las imágenes con el <strong>SHA de git</strong> como tag y despliega. No espera al tag: el trunk es lo que está en producción.",
					focus: ["cd", "aws"],
					packets: [
						{ from: "master", to: "cd", label: "sha 19d7bf7" },
						{ from: "cd", to: "aws", label: "deploy", tone: "ok" },
					],
					states: { aws: "ok" },
				},
				{
					title: "release-please lee los commits",
					text: "En paralelo, release-please calcula la siguiente versión: hubo un <code>feat</code>, así que sube MINOR.",
					focus: ["rp"],
					packets: [{ from: "master", to: "rp", label: "feat → MINOR", tone: "lavender" }],
				},
				{
					title: "Abre (o actualiza) el PR de release",
					text: "Un único PR <code>chore: release 1.3.0</code> que acumula el CHANGELOG hasta que decidas publicar.",
					focus: ["relpr"],
					packets: [{ from: "rp", to: "relpr", label: "CHANGELOG", tone: "lavender" }],
					badges: { relpr: "esperando merge" },
				},
				{
					title: "Merge humano → tag SemVer",
					text: "Al mergear el PR de release se crea el tag <code>v1.3.0</code> y el GitHub Release. Ese merge también es un push a master, así que el CD despliega la versión etiquetada.",
					focus: ["tag", "master"],
					packets: [
						{ from: "relpr", to: "master", label: "merge", tone: "lavender" },
						{ from: "relpr", to: "tag", label: "v1.3.0", tone: "ok" },
					],
					states: { tag: "ok" },
					badges: { relpr: "", tag: "v1.0 → v1.3.0" },
				},
			],
		},
	],
};

/* ------------------------------------------------------------------ */
/* b) GitHub Actions -> OIDC -> STS -> ECR -> CloudFormation -> smoke  */
/* ------------------------------------------------------------------ */
export const oidcFlow: FlowSpec = {
	id: "oidc-flow",
	title: "GitHub → AWS sin access keys",
	caption: "OIDC + STS: credenciales que duran minutos y solo sirven para este repo.",
	nodes: [
		{
			id: "job",
			label: "Job de Actions",
			sub: "id-token: write",
			c: 1,
			r: 1,
			m: [0, 1],
			kind: "actor",
			detail:
				"El workflow pide explícitamente el permiso <code>id-token: write</code>. Sin ese permiso, GitHub no le entrega un token OIDC. En el repo solo existe el ARN del rol (como secret), nunca una access key.",
		},
		{
			id: "oidc",
			label: "OIDC de GitHub",
			sub: "JWT firmado",
			c: 1,
			r: 0,
			m: [0, 0],
			detail:
				"GitHub firma un JWT con claims como <code>repo</code>, <code>ref</code> y <code>environment</code>. El token vive unos minutos y tiene audiencia <code>sts.amazonaws.com</code>.",
		},
		{
			id: "sts",
			label: "AWS STS",
			sub: "WebIdentity → creds",
			c: 0,
			r: 1,
			m: [1, 1],
			detail:
				"STS valida la firma del JWT contra el proveedor OIDC registrado en la cuenta y, si la política de confianza del rol lo permite, devuelve credenciales temporales.",
		},
		{
			id: "role",
			label: "Rol IAM",
			sub: "trust: repo + rama",
			c: 0,
			r: 0,
			m: [1, 0],
			kind: "gate",
			detail:
				"La política de confianza exige <code>aud = sts.amazonaws.com</code> y restringe el <code>sub</code> del token a este repositorio en <code>master</code> o en el environment <code>production</code>. Un fork, otra rama o un repo ajeno no pueden asumir el rol. Permisos acotados: push a ECR, cambios de stacks del proyecto y <code>iam:PassRole</code> hacia el rol de ejecución de CloudFormation.",
		},
		{
			id: "build",
			label: "Build imágenes",
			sub: "batch + online",
			c: 2,
			r: 1,
			m: [0, 2],
			detail:
				"Dos imágenes (matrix): batch y online. <code>provenance: false</code> porque Lambda exige un manifiesto simple. Caché de capas con el backend de GitHub Actions.",
		},
		{
			id: "ecr",
			label: "Amazon ECR",
			sub: "tag = SHA de git",
			c: 3,
			r: 1,
			m: [1, 2],
			kind: "store",
			detail:
				"Repositorios <strong>IMMUTABLE</strong>: un tag no se puede sobrescribir. El tag es el SHA del commit, así que cada imagen apunta a un commit exacto. Si el tag ya existe (re-run), el build se salta.",
		},
		{
			id: "cfn",
			label: "CloudFormation",
			sub: "online + batch",
			c: 4,
			r: 1,
			m: [1, 3],
			detail:
				"<code>aws cloudformation deploy</code> con <code>ImageTag=&lt;sha&gt;</code> y la versión del modelo leída de <code>config/model.json</code>. Lo ejecuta un rol de servicio de CloudFormation, no el rol de GitHub.",
		},
		{
			id: "smoke",
			label: "Smoke test",
			sub: "/health + /predict",
			c: 4,
			r: 0,
			m: [0, 3],
			detail:
				"Llama a <code>/health</code> (que devuelve la versión del modelo servida) y a <code>/predict</code> con un cliente de ejemplo. Si falla, el workflow queda en rojo.",
		},
	],
	edges: [
		{ from: "job", to: "oidc", label: "token?", kind: "request" },
		{ from: "oidc", to: "job", label: "JWT", kind: "return" },
		{ from: "job", to: "sts", label: "JWT", kind: "request" },
		{ from: "sts", to: "job", label: "creds", kind: "return" },
		{ from: "sts", to: "role", label: "asume" },
		{ from: "job", to: "build", label: "build" },
		{ from: "build", to: "ecr", label: "push" },
		{ from: "ecr", to: "cfn", label: "tag" },
		{ from: "cfn", to: "smoke", label: "verifica" },
	],
	scenarios: [
		{
			id: "main",
			label: "Flujo",
			steps: [
				{
					title: "El job arranca",
					text: "Push a master → job de CD con <code>permissions: id-token: write</code>. No hay ninguna <code>AWS_ACCESS_KEY_ID</code> en el repo.",
					focus: ["job"],
				},
				{
					title: "Pide un token OIDC a GitHub",
					text: "GitHub emite un JWT firmado que dice “soy el workflow X del repo Y en la rama master”.",
					focus: ["job", "oidc"],
					packets: [
						{ from: "job", to: "oidc", label: "solicitud" },
						{ from: "oidc", to: "job", label: "JWT", tone: "lavender" },
					],
				},
				{
					title: "AssumeRoleWithWebIdentity",
					text: "El job presenta el JWT a STS. STS verifica la firma y la política de confianza del rol (repo + rama).",
					focus: ["sts", "role"],
					packets: [
						{ from: "job", to: "sts", label: "JWT", tone: "lavender" },
						{ from: "sts", to: "role", label: "¿repo y rama OK?" },
					],
					states: { role: "ok" },
				},
				{
					title: "Credenciales temporales",
					text: "STS devuelve credenciales que expiran en ~1 h. Si alguien las roba de un log, caducan solas.",
					focus: ["job"],
					packets: [{ from: "sts", to: "job", label: "creds · 1 h", tone: "ok" }],
					badges: { job: "sin access keys" },
				},
				{
					title: "Build y push a ECR",
					text: "Se construyen las imágenes batch y online y se publican con el <strong>SHA de git</strong> como tag en repos inmutables.",
					focus: ["build", "ecr"],
					packets: [
						{ from: "job", to: "build", label: "docker buildx" },
						{ from: "build", to: "ecr", label: ":19d7bf7" },
					],
					badges: { ecr: "IMMUTABLE" },
				},
				{
					title: "CloudFormation deploy",
					text: "Los stacks se actualizan con <code>ImageTag=&lt;sha&gt;</code>. Rollback del stack automático si algo falla.",
					focus: ["cfn"],
					packets: [{ from: "ecr", to: "cfn", label: "ImageTag=sha" }],
					states: { cfn: "ok" },
				},
				{
					title: "Smoke test",
					text: "<code>/health</code> responde con la versión del modelo y <code>/predict</code> con una predicción real. Recién ahí el CD queda en verde.",
					focus: ["smoke"],
					packets: [{ from: "cfn", to: "smoke", label: "GET /health", tone: "ok" }],
					states: { smoke: "ok" },
					badges: { smoke: "200 OK" },
				},
			],
		},
	],
};

/* ------------------------------------------------------------------ */
/* c) Online request                                                   */
/* ------------------------------------------------------------------ */
export const onlineFlow: FlowSpec = {
	id: "online-flow",
	title: "Una predicción online, de ida y vuelta",
	caption: "API Gateway → Lambda (imagen de contenedor) → respuesta + métricas EMF.",
	nodes: [
		{
			id: "client",
			label: "Cliente",
			sub: "app / CRM",
			c: 0,
			r: 0,
			m: [0, 0],
			kind: "actor",
			detail:
				"Un sistema interno que pregunta: “¿este cliente se va a ir?”. Envía un JSON con las variables del cliente (las mismas que usa el batch).",
		},
		{
			id: "apigw",
			label: "API Gateway",
			sub: "HTTP API · 10 rps",
			c: 1,
			r: 0,
			m: [0, 1],
			detail:
				"HTTP API (más barata y simple que REST API). Throttling de <strong>10 rps</strong> sostenidos y ráfaga de 20 para proteger la Lambda y el costo. El timeout de integración es ~30 s; por eso la Lambda tiene 29 s.",
		},
		{
			id: "alias",
			label: "Alias live",
			sub: "Lambda alias",
			c: 2,
			r: 0,
			m: [0, 2],
			kind: "gate",
			detail:
				"La API nunca llama a una versión concreta, sino al alias <code>live</code>. CodeDeploy mueve los pesos del alias entre versiones durante el canary (90/10 → 100/0).",
		},
		{
			id: "lambda",
			label: "Lambda",
			sub: "contenedor · 2 GB",
			c: 3,
			r: 0,
			m: [0, 3],
			detail:
				"FastAPI empaquetada como imagen de contenedor (el stack científico no cabe en un zip). Valida el esquema, arma las 144 variables, predice la probabilidad calibrada, asigna segmento (alto ≥ 0,35; medio ≥ 0,15) y aplica reglas de negocio para sugerir una oferta de retención.",
		},
		{
			id: "mlflow",
			label: "MLflow + S3",
			sub: "models:/…/2",
			c: 4,
			r: 0,
			m: [1, 3],
			kind: "store",
			detail:
				"El modelo se descarga una sola vez por entorno (carga perezosa) desde el registry de MLflow, con artifacts en S3. La versión exacta viene de <code>config/model.json</code>, no de un alias mutable.",
		},
		{
			id: "emf",
			label: "Log EMF",
			sub: "JSON por predicción",
			c: 3,
			r: 1,
			m: [0, 4],
			detail:
				"Embedded Metric Format: la Lambda imprime una línea JSON en stdout con <code>HighRisk</code> (0/1), <code>Probability</code> y la dimensión <code>ModelVersion</code>. Sin llamadas a la API de CloudWatch, sin latencia extra.",
		},
		{
			id: "cw",
			label: "CloudWatch",
			sub: "métricas por versión",
			c: 4,
			r: 1,
			m: [1, 4],
			kind: "store",
			detail:
				"CloudWatch Logs extrae las métricas del EMF en ~1 minuto. Como la dimensión es <code>ModelVersion</code>, se puede alarmar solo sobre la versión nueva durante un canary. En una semana pasaron ~51 mil predicciones.",
		},
	],
	edges: [
		{ from: "client", to: "apigw", label: "POST", kind: "request" },
		{ from: "apigw", to: "alias", label: "invoke", kind: "request" },
		{ from: "alias", to: "lambda", label: "v. N", kind: "request" },
		{ from: "lambda", to: "mlflow", label: "GET", kind: "request" },
		{ from: "mlflow", to: "lambda", label: "modelo", kind: "return" },
		{ from: "lambda", to: "alias", kind: "return" },
		{ from: "alias", to: "apigw", kind: "return" },
		{ from: "apigw", to: "client", label: "200", kind: "return" },
		{ from: "lambda", to: "emf", label: "stdout" },
		{ from: "emf", to: "cw", label: "~1 min" },
	],
	scenarios: [
		{
			id: "main",
			label: "Flujo",
			steps: [
				{
					title: "El cliente envía un POST /predict",
					text: "Un JSON con las variables de un cliente del banco (las mismas que ve el batch).",
					focus: ["client"],
					packets: [{ from: "client", to: "apigw", label: "{ cliente }" }],
				},
				{
					title: "API Gateway aplica throttling",
					text: "Hasta <strong>10 rps</strong> sostenidos (ráfaga 20). Lo que exceda recibe 429 y no llega a la Lambda.",
					focus: ["apigw"],
					packets: [{ from: "apigw", to: "alias", label: "invoke" }],
					badges: { apigw: "≤ 10 rps" },
				},
				{
					title: "El alias live elige la versión",
					text: "Fuera de un despliegue, el 100 % va a la versión estable. Durante un canary, el alias reparte 90/10.",
					focus: ["alias"],
					packets: [{ from: "alias", to: "lambda", label: "versión N" }],
				},
				{
					title: "Primera vez: carga el modelo",
					text: "Si el entorno está frío, descarga el modelo exacto (<code>bank-attrition/2</code>) desde MLflow/S3 y lo deja en memoria. Esto es justo lo que causó el incidente de cold start.",
					focus: ["lambda", "mlflow"],
					packets: [
						{ from: "lambda", to: "mlflow", label: "GET modelo v2" },
						{ from: "mlflow", to: "lambda", label: "modelo", tone: "lavender" },
					],
					badges: { lambda: "modelo en memoria" },
				},
				{
					title: "Predice, segmenta y sugiere una oferta",
					text: "Probabilidad calibrada → segmento (<code>alto</code> si ≥ 0,35) → la primera regla de negocio que se cumple define la oferta de retención.",
					focus: ["lambda"],
				},
				{
					title: "Respuesta al cliente",
					text: "Ejemplo ilustrativo: <code>{probabilidad: 0.41, segmento: \"alto\", oferta: \"…\", version_modelo: \"2\"}</code>. Una vez caliente, responde en decenas de milisegundos.",
					focus: ["client"],
					packets: [
						{ from: "lambda", to: "alias", label: "200", tone: "ok" },
						{ from: "alias", to: "apigw", tone: "ok" },
						{ from: "apigw", to: "client", label: "prob · segmento · oferta", tone: "ok" },
					],
					states: { client: "ok" },
				},
				{
					title: "Log EMF → métricas en CloudWatch",
					text: "Una línea de log por predicción con <code>HighRisk=1</code>, <code>Probability=0.41</code> y <code>ModelVersion=2</code>. CloudWatch la convierte en métrica sin código extra.",
					focus: ["emf", "cw"],
					packets: [
						{ from: "lambda", to: "emf", label: "EMF", tone: "lavender" },
						{ from: "emf", to: "cw", label: "HighRisk · Probability", tone: "lavender" },
					],
					badges: { cw: "dim: ModelVersion" },
				},
			],
		},
	],
};

/* ------------------------------------------------------------------ */
/* d) Model canary with CodeDeploy: OK path vs alarm -> rollback       */
/* ------------------------------------------------------------------ */
const canaryCommon: FlowStep[] = [
	{
		title: "PR que cambia config/model.json",
		text: "Promover un modelo es un cambio de código: <code>{\"version\": \"2\", \"max_high_risk_rate\": 0.23, \"min_predictions\": 30}</code>. Revisión, CI y merge.",
		focus: ["pr"],
		states: { new: "off" },
		badges: { pr: "v1 → v2", live: "v1 100 %" },
		edgeLabels: { "to-old": "100 %", "to-new": "0 %" },
		edgeStates: { "to-new": "off", "to-old": "on" },
	},
	{
		title: "CD publica una versión nueva de la Lambda",
		text: "La descripción de la versión incluye la versión del modelo, así que cambiar <em>solo</em> el modelo también publica una versión nueva y dispara el canary.",
		focus: ["cd", "cdep"],
		packets: [
			{ from: "pr", to: "cd", label: "merge" },
			{ from: "cd", to: "cdep", label: "AppSpec" },
		],
		states: { new: "idle" },
		badges: { new: "0 % tráfico" },
	},
	{
		title: "Hook BeforeAllowTraffic: precalentar",
		text: "Antes de mover un solo usuario, el hook invoca la versión nueva <strong>directo</strong> (no el alias) con <code>{\"warmup\": true}</code> hasta que 3 entornos tienen el modelo cargado.",
		focus: ["hook", "new"],
		packets: [
			{ from: "cdep", to: "hook", label: "BeforeAllowTraffic" },
			{ from: "hook", to: "new", label: "warmup ×3", tone: "lavender" },
			{ from: "new", to: "hook", label: "model_loaded ✓", tone: "ok" },
		],
		states: { hook: "ok" },
		badges: { hook: "Succeeded · 73 s" },
	},
	{
		title: "10 % del tráfico a la versión nueva",
		text: "CodeDeploy mueve los pesos del alias <code>live</code>: 90 % sigue en el modelo anterior y 10 % prueba el nuevo, durante 10 minutos.",
		focus: ["live", "old", "new"],
		packets: [
			{ from: "cdep", to: "live", via: "weights", label: "pesos 90/10" },
			{ from: "users", to: "live", label: "requests" },
			{ from: "live", to: "old", label: "90 %" },
			{ from: "live", to: "new", label: "10 %", tone: "lavender" },
		],
		badges: { live: "v1 90 % · v2 10 %", new: "10 % tráfico" },
		edgeLabels: { "to-old": "90 %", "to-new": "10 %" },
		edgeStates: { "to-new": "on" },
		meter: { label: "tráfico a v2", value: 10, tone: "lavender" },
	},
];

export const canaryFlow: FlowSpec = {
	id: "canary-flow",
	title: "Canary de modelo con rollback automático",
	caption: "Elige el escenario: el camino feliz (promoción real v1 → v2) o un modelo malo que dispara la alarma.",
	nodes: [
		{
			id: "pr",
			label: "PR model.json",
			sub: "version + umbral",
			c: 0,
			r: 0,
			m: [0, 0],
			kind: "actor",
			detail:
				"<code>config/model.json</code> fija la versión del registry que sirve producción y el umbral de calidad del canary. El umbral viaja en el mismo PR que la versión: si cambias de modelo, recalculas su línea base.",
		},
		{
			id: "cd",
			label: "CD + CloudFormation",
			sub: "versión N+1",
			c: 1,
			r: 0,
			m: [1, 0],
			detail:
				"El CD pasa <code>ModelVersion</code>, <code>MaxHighRiskRate</code> y <code>MinPredictions</code> como parámetros. CloudFormation publica la versión N+1 y crea la alarma de calidad para esa versión.",
		},
		{
			id: "cdep",
			label: "CodeDeploy",
			sub: "canary 10 % · 10 min",
			c: 2,
			r: 0,
			m: [1, 1],
			detail:
				"Deployment group con <code>AlarmConfiguration</code> (3 alarmas) y <code>AutoRollbackConfiguration</code> con <code>DEPLOYMENT_STOP_ON_ALARM</code>. Si cualquier alarma pasa a ALARM durante el canary, revierte solo.",
		},
		{
			id: "hook",
			label: "Hook prewarm",
			sub: "BeforeAllowTraffic",
			c: 3,
			r: 0,
			m: [0, 1],
			kind: "gate",
			detail:
				"Lambda que lee la versión destino del AppSpec y la invoca con <code>Qualifier=N+1</code>. Reintenta hasta tener 3 entornos con el modelo cargado; si no lo logra en 8 min, falla el deployment <strong>sin haber enviado tráfico</strong>. Nació del incidente de cold start.",
		},
		{
			id: "users",
			label: "Tráfico real",
			sub: "clientes",
			c: 1,
			r: 1,
			hideMobile: true,
			kind: "actor",
			detail: "Las requests normales de producción (en la demo, generadas con un script de tráfico para tener ≥ 30 predicciones por minuto en la versión nueva).",
		},
		{
			id: "live",
			label: "Alias live",
			sub: "pesos por versión",
			c: 2,
			r: 1,
			m: [1, 2],
			kind: "gate",
			detail: "El punto de control del canary: un alias con dos versiones y pesos. Ni la API ni los clientes se enteran del cambio.",
		},
		{
			id: "old",
			label: "Versión N",
			sub: "modelo v1",
			c: 3,
			r: 2,
			m: [1, 3],
			detail: "La versión estable. Sigue atendiendo el 90 % y es a donde vuelve el 100 % si hay rollback.",
		},
		{
			id: "new",
			label: "Versión N+1",
			sub: "modelo v2",
			c: 3,
			r: 1,
			m: [0, 2],
			detail: "La candidata. Emite sus métricas EMF con <code>ModelVersion=2</code>, así que la alarma de calidad la mide aislada del 90 % restante.",
		},
		{
			id: "alarms",
			label: "3 alarmas",
			sub: "errores·5xx·calidad",
			c: 4,
			r: 1,
			m: [0, 3],
			kind: "gate",
			detail:
				"1) Errores de la Lambda en el alias (≥ 1/min). 2) 5xx de la API. 3) Calidad: <code>IF(n ≥ 30, tasa_alto, 0) &gt; 0.23</code> en <strong>2 de 2 minutos</strong>, solo para la versión nueva. Las dos primeras detectan un modelo roto; la tercera, un modelo malo que responde 200.",
		},
	],
	edges: [
		{ from: "pr", to: "cd", label: "merge" },
		{ from: "cd", to: "cdep", label: "AppSpec" },
		{ from: "cdep", to: "hook", label: "hook" },
		{ from: "hook", to: "new", label: "warmup", kind: "request" },
		{ from: "new", to: "hook", label: "listo", kind: "return" },
		{ id: "weights", from: "cdep", to: "live", label: "pesos", kind: "control" },
		{ id: "rollback", from: "cdep", to: "live", label: "rollback", kind: "rollback", priority: true },
		{ from: "users", to: "live", label: "requests" },
		{ id: "to-old", from: "live", to: "old", label: "100 %", sides: ["b", "l"], priority: true },
		{ id: "to-new", from: "live", to: "new", label: "0 %", priority: true },
		{ from: "new", to: "alarms", label: "métricas" },
		{
			from: "alarms",
			to: "cdep",
			label: "vigila",
			kind: "control",
			msides: ["b", "r"],
			mwp: [
				[0, 3.62],
				[1.68, 3.62],
				[1.68, 1],
			],
		},
	],
	scenarios: [
		{
			id: "ok",
			label: "✓ Camino OK → 100 %",
			steps: [
				...canaryCommon,
				{
					title: "Las alarmas miran solo a v2",
					text: "Real (08/12): la v2 recibió 42-61 predicciones/min con ~9-10 % de “alto riesgo”, muy por debajo del umbral de 23 %.",
					focus: ["new", "alarms"],
					packets: [{ from: "new", to: "alarms", label: "HighRisk ≈ 10 %", tone: "ok" }],
					states: { alarms: "ok" },
					badges: { alarms: "OK" },
				},
				{
					title: "Un pico de un minuto no basta",
					text: "A las 00:33 hubo un minuto con <strong>23,8 %</strong> de alto riesgo sobre 42 predicciones. Superó el umbral… pero la regla exige 2 de 2 minutos. No hubo rollback falso.",
					focus: ["alarms"],
					packets: [{ from: "new", to: "alarms", label: "00:33 → 23,8 %", tone: "warn" }],
					states: { alarms: "warn" },
					badges: { alarms: "1 de 2 min" },
				},
				{
					title: "10 minutos limpios → 100 %",
					text: "Sin alarmas durante la ventana, CodeDeploy mueve el 100 % a la versión nueva. Deployment <em>Succeeded</em> sin un solo paso manual en AWS.",
					focus: ["live", "new"],
					packets: [
						{ from: "alarms", to: "cdep", label: "OK", tone: "ok" },
						{ from: "cdep", to: "live", via: "weights", label: "100 % → N+1", tone: "ok" },
					],
					states: { alarms: "ok", new: "ok", old: "off", cdep: "ok" },
					badges: { alarms: "OK", live: "v2 100 %", new: "100 % tráfico" },
		edgeLabels: { "to-old": "0 %", "to-new": "100 %" },
		edgeStates: { "to-old": "off" },
					meter: { label: "tráfico a v2", value: 100, tone: "ok" },
				},
			],
		},
		{
			id: "alarma",
			label: "✕ Alarma → rollback",
			steps: [
				...canaryCommon,
				{
					title: "Un modelo malo responde 200… pero marca de más",
					text: "Supón una v2 descalibrada que marca como “alto riesgo” al 40 % de los clientes. No hay errores ni 5xx: solo la alarma de calidad lo puede ver.",
					focus: ["new", "alarms"],
					packets: [{ from: "new", to: "alarms", label: "HighRisk ≈ 40 %", tone: "err" }],
					states: { alarms: "warn" },
					badges: { alarms: "1 de 2 min" },
				},
				{
					title: "Segundo minuto sobre el umbral → ALARM",
					text: "Con n ≥ 30 por minuto y 2 de 2 minutos sobre 0,23, la alarma pasa a ALARM. La probabilidad de que eso pase por azar con un modelo sano es ~0,5 %.",
					focus: ["alarms", "cdep"],
					packets: [{ from: "alarms", to: "cdep", label: "ALARM", tone: "err" }],
					states: { alarms: "err", cdep: "err", new: "err" },
					badges: { alarms: "ALARM" },
				},
				{
					title: "Rollback automático",
					text: "CodeDeploy detiene el canary (<code>DEPLOYMENT_STOP_ON_ALARM</code>) y devuelve el 100 % a la versión N en segundos. CloudFormation revierte el stack y el CD queda en rojo: falla de forma segura y visible. Para reintentar, se revierte o corrige el PR.",
					focus: ["live", "old"],
					packets: [{ from: "cdep", to: "live", via: "rollback", label: "100 % → N", tone: "err" }],
					states: { old: "ok", new: "off" },
					badges: { live: "v1 100 %", new: "rollback · 0 %" },
		edgeLabels: { "to-old": "100 %", "to-new": "0 %" },
		edgeStates: { "to-new": "off" },
					meter: { label: "tráfico a v2", value: 0, tone: "err" },
				},
			],
		},
	],
};

/* ------------------------------------------------------------------ */
/* e) Monthly batch                                                    */
/* ------------------------------------------------------------------ */
export const batchFlow: FlowSpec = {
	id: "batch-flow",
	title: "Batch mensual: scoring + drift",
	caption: "Sin servidores encendidos: una tarea ECS que vive unos minutos al mes.",
	nodes: [
		{
			id: "sched",
			label: "EventBridge Scheduler",
			sub: "día 1 · 06:00 Lima",
			c: 1,
			r: 0,
			m: [0, 0],
			kind: "actor",
			detail:
				"<code>cron(0 6 1 * ? *)</code> con zona horaria <code>America/Lima</code> (sin hacer cuentas de UTC) y política de reintentos con <strong>2 intentos</strong> extra. Una alarma vigila errores del target.",
		},
		{
			id: "ecs",
			label: "Tarea ECS Fargate",
			sub: "1 vCPU · 2 GB",
			c: 1,
			r: 1,
			m: [0, 1],
			detail:
				"Contenedor batch con el mismo paquete Python que el entrenamiento y la API (<code>attrition</code>). Sin NAT Gateway: la tarea recibe IP pública en una subnet pública, lo que ahorra ~32 USD/mes.",
		},
		{
			id: "raw",
			label: "S3 · raw/",
			sub: "datos del mes",
			c: 0,
			r: 1,
			m: [1, 0],
			kind: "store",
			detail: "Bucket versionado, cifrado y sin acceso público. Cada periodo vive en su carpeta <code>raw/&lt;yyyymm&gt;/</code>.",
		},
		{
			id: "mlflow",
			label: "MLflow registry",
			sub: "versión fija",
			c: 1,
			r: 2,
			m: [1, 1],
			kind: "store",
			detail:
				"El batch usa la misma versión que la API: el CD inyecta <code>MODEL_VERSION</code> desde <code>config/model.json</code>. El batch no tiene canary; si una versión es mala, se revierte el PR.",
		},
		{
			id: "scores",
			label: "S3 · scores/",
			sub: "csv + parquet",
			c: 2,
			r: 0,
			m: [0, 2],
			kind: "store",
			detail:
				"Una fila por cliente: probabilidad, decil, segmento de riesgo y oferta sugerida, más la versión del modelo, el alias y el <code>run_id</code> de MLflow (linaje completo).",
		},
		{
			id: "drift",
			label: "Reporte de drift",
			sub: "PSI + HTML",
			c: 2,
			r: 1,
			m: [1, 2],
			kind: "store",
			detail:
				"PSI por variable y del score contra el entrenamiento, más un reporte HTML por mes en <code>monitoring/</code>. Umbrales: &lt; 0,10 estable, 0,10–0,25 alerta, &gt; 0,25 crítico.",
		},
		{
			id: "cw",
			label: "CloudWatch",
			sub: "métrica max_psi",
			c: 2,
			r: 2,
			m: [0, 3],
			detail: "La tarea publica <code>max_psi</code> con dimensiones de modelo y periodo.",
		},
		{
			id: "alarm",
			label: "Alarma de drift",
			sub: "max_psi > 0,25",
			c: 3,
			r: 2,
			m: [1, 3],
			kind: "gate",
			detail: "Una de las 9 alarmas del proyecto. No reentrena sola: avisa para que alguien mire la evidencia.",
		},
		{
			id: "sns",
			label: "SNS",
			sub: "email de alerta",
			c: 4,
			r: 2,
			m: [1, 4],
			detail: "Tópico de alertas compartido por todas las alarmas (online, batch, MLflow) y por el Budget.",
		},
		{
			id: "team",
			label: "Responsable",
			sub: "¿reentrenar?",
			c: 4,
			r: 1,
			m: [0, 4],
			kind: "actor",
			detail: "Decisión humana con datos: drift de entradas no implica degradación del modelo. Ver la historia 3.",
		},
	],
	edges: [
		{ from: "sched", to: "ecs", label: "RunTask" },
		{ from: "raw", to: "ecs", label: "datos", msides: ["b", "t"] },
		{ from: "mlflow", to: "ecs", label: "modelo" },
		{ from: "ecs", to: "scores", label: "scores" },
		{ from: "ecs", to: "drift", label: "PSI", msides: ["b", "t"] },
		{ from: "ecs", to: "cw", label: "métrica", msides: ["l", "l"] },
		{ from: "cw", to: "alarm", label: "max_psi" },
		{ from: "alarm", to: "sns", label: "ALARM" },
		{ from: "sns", to: "team", label: "email" },
	],
	scenarios: [
		{
			id: "main",
			label: "Flujo",
			steps: [
				{
					title: "Día 1, 06:00 (hora de Lima)",
					text: "EventBridge Scheduler dispara el cron mensual. Con zona horaria explícita y 2 reintentos si el lanzamiento falla.",
					focus: ["sched"],
									},
				{
					title: "Lanza la tarea ECS",
					text: "Fargate: 1 vCPU, 2 GB. No hay nada encendido el resto del mes.",
					focus: ["ecs"],
					packets: [{ from: "sched", to: "ecs", label: "RunTask" }],
				},
				{
					title: "Lee los datos del mes desde S3",
					text: "Clientes y requerimientos del periodo, con las mismas transformaciones que en entrenamiento (un solo paquete Python).",
					focus: ["raw"],
					packets: [
						{ from: "raw", to: "ecs", label: "CSV del mes", tone: "lavender" },
					],
				},
				{
					title: "Carga la versión fija del modelo",
					text: "La misma que sirve la API, tomada de <code>config/model.json</code>.",
					focus: ["mlflow"],
					packets: [{ from: "mlflow", to: "ecs", label: "modelo v2", tone: "lavender" }],
				},
				{
					title: "Puntúa a toda la cartera",
					text: "Probabilidad calibrada, decil, segmento (alto / medio / bajo) y oferta de retención sugerida por reglas de negocio.",
					focus: ["ecs"],
					badges: { ecs: "scores + oferta" },
				},
				{
					title: "Escribe los scores con linaje",
					text: "Cada fila lleva versión del modelo y <code>run_id</code>: dentro de seis meses se puede saber qué modelo puntuó a quién.",
					focus: ["scores"],
					packets: [{ from: "ecs", to: "scores", label: "scores + run_id", tone: "ok" }],
					states: { scores: "ok" },
				},
				{
					title: "Calcula drift (PSI)",
					text: "En enero de 2025 la proporción de clientes de provincia saltó de ~40 % a 69 %: PSI <strong>0,41</strong> frente al entrenamiento.",
					focus: ["drift"],
					packets: [{ from: "ecs", to: "drift", label: "PSI por variable" }],
					states: { drift: "warn" },
					badges: { drift: "max PSI 0,41" },
				},
				{
					title: "Publica la métrica",
					text: "<code>max_psi = 0,41</code> llega a CloudWatch.",
					focus: ["cw"],
					packets: [{ from: "ecs", to: "cw", label: "max_psi=0,41", tone: "warn" }],
				},
				{
					title: "Alarma → SNS → personas",
					text: "0,41 &gt; 0,25: la alarma salta y llega un correo. La alarma no reentrena: abre una conversación con evidencia.",
					focus: ["alarm", "sns", "team"],
					packets: [
						{ from: "cw", to: "alarm", tone: "err" },
						{ from: "alarm", to: "sns", label: "ALARM", tone: "err" },
						{ from: "sns", to: "team", label: "email", tone: "err" },
					],
					states: { alarm: "err" },
					badges: { team: "revisar etiquetas" },
				},
			],
		},
	],
};

/* ------------------------------------------------------------------ */
/* f) Training loop                                                    */
/* ------------------------------------------------------------------ */
export const trainFlow: FlowSpec = {
	id: "train-flow",
	title: "Ciclo de entrenamiento: proponer no es desplegar",
	caption: "5 candidatos compiten; la compuerta decide si alguno merece ser challenger; Git decide si va a producción.",
	nodes: [
		{
			id: "data",
			label: "Datos 202408",
			sub: "56 000 clientes",
			c: 0,
			r: 0,
			m: [0, 0],
			kind: "store",
			detail: "Clientes con 6 meses de historia (<code>_MENOS0</code> … <code>_MENOS5</code>) y sus requerimientos (reclamos, solicitudes). Tasa de fuga ~15,5 %. La versión de datos se registra como hash.",
		},
		{
			id: "feat",
			label: "Features",
			sub: "144 variables",
			c: 1,
			r: 0,
			m: [0, 1],
			detail:
				"Para cada serie mensual: media, desviación, mínimo, máximo, pendiente, último/media, delta y meses activos. Conteos de requerimientos por tipo y producto. <strong>DICTAMEN se excluye</strong>: es el resultado del requerimiento y puede no existir al momento de puntuar.",
		},
		{
			id: "split",
			label: "Split 60/20/20",
			sub: "estratificado",
			c: 2,
			r: 0,
			m: [0, 2],
			detail: "Train para ajustar, valid para elegir y calibrar, test <strong>una sola vez</strong> para el reporte y la compuerta.",
		},
		{
			id: "models",
			label: "5 candidatos",
			sub: "LR·RF·LGBM·HGB·Opt",
			c: 3,
			r: 0,
			m: [0, 3],
			detail:
				"AUC de validación: LogReg 0,797 · RandomForest 0,822 · HistGB 0,834 · LightGBM 0,836 · LightGBM + Optuna 0,838. Cada uno es un run anidado en MLflow con parámetros, métricas y gráficos.",
		},
		{
			id: "select",
			label: "Selección",
			sub: "AUC valid · gap≤0,05",
			c: 4,
			r: 0,
			m: [0, 4],
			kind: "gate",
			detail: "Gana el mejor AUC de validación entre los que no sobreajustan (train − valid ≤ 0,05). Ganó LightGBM con Optuna (gap 0,039).",
		},
		{
			id: "calib",
			label: "Calibración",
			sub: "sigmoid (Platt)",
			c: 4,
			r: 1,
			m: [1, 4],
			detail: "Los segmentos usan umbrales absolutos (0,35 / 0,15), así que la probabilidad tiene que significar algo. Platt conserva el ranking y no crea empates. ECE en test: 0,009.",
		},
		{
			id: "gate",
			label: "Compuerta",
			sub: "AUC≥0,70 · KS≥0,30",
			c: 3,
			r: 1,
			m: [1, 3],
			kind: "gate",
			detail: "Sobre test: AUC ≥ 0,70, KS ≥ 0,30, ECE ≤ 0,05, gap ≤ 0,05 y mejor que el champion actual. Si no pasa, el modelo queda registrado como experimento, no como candidato.",
		},
		{
			id: "registry",
			label: "MLflow Registry",
			sub: "@challenger/champion",
			c: 2,
			r: 1,
			m: [1, 2],
			kind: "store",
			detail: "MLflow 3 autoalojado en EC2, artifacts en S3, credenciales en Secrets Manager y backup de la base cada 15 min. Los aliases dicen qué es candidato; no qué está en producción.",
		},
		{
			id: "git",
			label: "config/model.json",
			sub: "PR de promoción",
			c: 1,
			r: 1,
			m: [1, 1],
			detail: "La versión de producción vive en Git. Promover = PR que cambia un número. Revertir = revert del PR. Queda auditado quién, cuándo y por qué.",
		},
		{
			id: "prod",
			label: "Producción",
			sub: "canary + batch",
			c: 0,
			r: 1,
			m: [1, 0],
			detail: "El merge dispara el CD: canary en la API y nueva task definition en el batch.",
		},
	],
	edges: [
		{ from: "data", to: "feat", label: "6 meses" },
		{ from: "feat", to: "split" },
		{ from: "split", to: "models", label: "train" },
		{ from: "models", to: "select", label: "valid" },
		{ from: "select", to: "calib" },
		{ from: "calib", to: "gate", label: "test" },
		{ from: "gate", to: "registry", label: "registra" },
		{ from: "registry", to: "git", label: "PR" },
		{ from: "git", to: "prod", label: "merge" },
	],
	scenarios: [
		{
			id: "main",
			label: "Flujo",
			steps: [
				{
					title: "Datos → 144 variables",
					text: "Ventanas de 6 meses resumidas en tendencias. DICTAMEN fuera por riesgo de leakage.",
					focus: ["data", "feat"],
					packets: [{ from: "data", to: "feat", label: "6 meses" }],
				},
				{
					title: "Split 60/20/20",
					text: "Test queda sellado: no participa en la selección ni en la calibración.",
					focus: ["split"],
					packets: [{ from: "feat", to: "split" }],
				},
				{
					title: "Compiten 5 candidatos",
					text: "Regresión logística, Random Forest, LightGBM, HistGradientBoosting y LightGBM con Optuna. Todo trazado en MLflow.",
					focus: ["models"],
					packets: [{ from: "split", to: "models", label: "train" }],
					badges: { models: "valid AUC 0,80–0,84" },
				},
				{
					title: "Selección por validación",
					text: "Mejor AUC de validación con gap ≤ 0,05 → <strong>LightGBM + Optuna</strong> (0,838).",
					focus: ["select"],
					packets: [{ from: "models", to: "select", label: "valid" }],
					badges: { select: "lgbm_optuna" },
				},
				{
					title: "Calibración",
					text: "Sigmoid sobre valid: 0,35 significa ~35 % de probabilidad real de fuga.",
					focus: ["calib"],
					packets: [{ from: "select", to: "calib" }],
					badges: { calib: "ECE 0,009" },
				},
				{
					title: "Compuerta de calidad sobre test",
					text: "AUC 0,839 ≥ 0,70 · KS 0,51 ≥ 0,30 · ECE 0,009 ≤ 0,05. Pasa.",
					focus: ["gate"],
					packets: [{ from: "calib", to: "gate", label: "test (1 vez)" }],
					states: { gate: "ok" },
					badges: { gate: "AUC 0,84 · KS 0,51" },
				},
				{
					title: "MLflow guarda el candidato",
					text: "Se registra como nueva versión con alias <code>@challenger</code>. Producción todavía no cambió.",
					focus: ["registry"],
					packets: [{ from: "gate", to: "registry", label: "@challenger", tone: "lavender" }],
					badges: { registry: "v2 @challenger" },
				},
				{
					title: "Git decide",
					text: "Un PR cambia <code>config/model.json</code> a la versión 2. Al mergearlo, entra a producción con canary.",
					focus: ["git", "prod"],
					packets: [
						{ from: "registry", to: "git", label: "PR", tone: "lavender" },
						{ from: "git", to: "prod", label: "merge → canary", tone: "ok" },
					],
					states: { prod: "ok" },
				},
			],
		},
	],
};
