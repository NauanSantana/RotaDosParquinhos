# 🎠 Rota dos Parquinhos — Campo Grande, MS

Mapa interativo de parques infantis e agenda de eventos para crianças em Campo Grande.
Parte do projeto **A Trilha da Infância**.

---

## 🧭 O que este projeto é (e o que NÃO é)

**É**: Um app React completo, funcional, pronto para publicar no Vercel.
Todos os dados (parques, eventos, avaliações, fotos, favoritos, usuários) ficam salvos no **navegador do visitante** (localStorage). Não depende de servidor, banco de dados ou backend.

**Não é**: Uma plataforma colaborativa em tempo real. Avaliações feitas pela mãe A não aparecem pro pai B, porque cada navegador tem seus próprios dados. Isso é ideal para **validar o produto com usuários reais** antes de investir em backend. Quando o projeto ganhar tração, migra-se pra Supabase (grátis, 15 min de setup).

---

## 🚀 Deploy no Vercel — passo a passo

### 1. Instale as dependências localmente (opcional, só pra testar)
Se tiver Node.js instalado:
```bash
npm install
npm run dev
```
Abre em `http://localhost:3000`.

### 2. Suba para o GitHub
```bash
git init
git add .
git commit -m "Primeira versão — Rota dos Parquinhos"
git branch -M main
# Crie um repo em https://github.com/new chamado "rota-parquinhos" e cole o comando abaixo
git remote add origin https://github.com/SEU-USUARIO/rota-parquinhos.git
git push -u origin main
```

### 3. Deploy no Vercel
1. Entre em https://vercel.com e faça login com GitHub.
2. Clique em **"Add New..."** → **"Project"**.
3. Selecione o repositório `rota-parquinhos`.
4. Na tela de configuração, **não precisa mexer em nada** — o Vercel detecta Vite automaticamente por causa do `vercel.json`.
5. Clique em **"Deploy"**.
6. Em ~1 minuto seu app estará no ar num link tipo `rota-parquinhos-xxx.vercel.app`.

### 4. Apontar domínio próprio (opcional, quando quiser)
No painel do projeto no Vercel → **Settings → Domains** → adicionar domínio.
Se for algo como `parquinhos.santanatintas.com.br`, basta configurar o CNAME no HostGator/registro.br apontando pro Vercel.

---

## 🔐 Acesso admin

Já vem com um usuário admin pronto pra testar edições e publicar destaques:

- **Email**: `admin@santanatintas.com.br`
- **Senha**: `admin123`

⚠️ **Troque essas credenciais antes de publicar pra público**. Edite `src/App.jsx`, linha com `DEFAULT_ADMIN`. Em produção séria, esse tipo de coisa não fica em código frontend — é mais uma razão pra quando crescer migrar pra Supabase.

Como admin, você pode:
- ➕ Adicionar novos parques (clicando no mapa)
- ⭐ Marcar parques/eventos como "Parceiro Destaque" (monetização)
- 📸 Subir fotos
- 📅 Publicar eventos na Agenda

---

## 📂 Estrutura do projeto

```
rota-parquinhos/
├── index.html              # Entry point do Vite
├── package.json            # Dependências
├── vite.config.js          # Config do bundler
├── vercel.json             # Config de deploy no Vercel
├── public/
│   └── favicon.svg         # Ícone
└── src/
    ├── main.jsx            # Ponto de entrada React
    ├── App.jsx             # App completo (UI + lógica)
    ├── App.css             # Estilos globais
    └── data/
        └── parquesSeed.js  # 12 parques reais de CG + 4 eventos exemplo
```

---

## 🔧 Próximos passos recomendados

**Curto prazo (esta semana)**
- [ ] Revisar coordenadas dos 12 parques semente com o Google Maps
- [ ] Tirar fotos reais de 3-4 parques e subir pelo próprio app
- [ ] Compartilhar o link com 10-20 famílias pra ver uso real
- [ ] Integrar com o canal "A Trilha da Infância" (YouTube/Instagram)

**Médio prazo (próximo mês)**
- [ ] Registrar no Google Meu Negócio pra aparecer em buscas locais
- [ ] Cadastrar o app no Google Search Console
- [ ] Ativar o `BANNER_ATIVO = true` (em `src/App.jsx`) quando tiver parceiro pago

**Longo prazo (quando validar)**
- [ ] Migrar `localStorage` → Supabase (dados compartilhados entre todos)
- [ ] Adicionar PWA (instalar como app no celular)
- [ ] Integrar com API da Prefeitura pra importar eventos automaticamente
- [ ] Fotos em CDN (Cloudinary) ao invés de base64

---

## 💡 Por que assim e não "backend completo"?

Quando o outro Claude gerou o código original, ele assumiu um backend que não existia. Se eu te entregasse "backend completo" agora:
- Você precisaria de servidor (R$ 30-200/mês)
- Banco de dados (mais complexidade)
- ~20 horas de dev adicional
- Pra validar uma hipótese que você ainda não sabe se funciona

**Regra de ouro de produto digital**: valida primeiro no mais simples possível. Se 500 famílias usarem em 3 meses, aí faz sentido investir em backend. Se 10 usarem, você economizou R$ 2000 de dev.

---

## 🛠️ Comandos úteis

```bash
npm install        # Instala dependências
npm run dev        # Desenvolvimento local (hot reload)
npm run build      # Gera versão de produção em /dist
npm run preview    # Testa a versão de produção localmente
```

---

**Feito com ❤️ para as famílias de Campo Grande.**
