# Jogos da Fome — Arena

Arena 3D (Three.js + Vite) baseada no mapa "Véu de Areia", reduzida e sem construções.

```bash
npm install
npm run dev      # abre em http://localhost:5173
```

Controles: clique na tela · WASD anda · Shift corre · Espaço pula · mouse gira a câmera · roda dá zoom.

## O que tem
- **Mapa pequeno**: 640 × 640 m, arena jogável de 270 m de raio (`src/config/worldConfig.js`, `src/config/arena.js`). Sem vilas, casas, torres ou pontes; lago central de 62 m e rios estreitos.
- **Campo de força invisível** no limite da arena: choque (relâmpagos, flash, som), arremesso para dentro e dano (`src/systems/Barrier.js`; ajustes em `arena.js`).
- **Cornucópia** no meio da ilha, com suprimentos e 24 plataformas de tributos em círculo + contagem regressiva (`src/world/Cornucopia.js`).
- **Personagem**: Y Bot (`public/assets/models/Y_Bot.fbx`), animado por código (o FBX não traz animações).
- Árvores `.glb` do pacote do mapa (acácia e carvalho) e foto do chão.
