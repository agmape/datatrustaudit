# DataTrust Audit — frontend

Interface web do DataTrust Audit (React + Vite + TypeScript + Tailwind + shadcn/ui).

## Rodar localmente

```sh
npm ci
npm run dev   # http://localhost:8080 (proxy de /api para DT_API_TARGET, padrão http://127.0.0.1:8000)
```

## Build

```sh
npm run build   # gera dist/
```

O deploy é feito pela Vercel a partir deste diretório (`vercel.json`).
