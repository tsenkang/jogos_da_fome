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

## Créditos dos modelos
- Espada: "(FREE) Turkish fantasy sword", de Joan LP — https://sketchfab.com/3d-models/free-turkish-fantasy-sword-8335d562e589403baa404fa4f24a7203 — licença CC-BY 4.0 (texturas reduzidas para o jogo).
- Escudo: "Apollo's shield", de rubenve — https://sketchfab.com/3d-models/apollos-shield-114a2f315e734ba1b7f3c3b75fcb34fa — licença CC-BY 4.0 (texturas reduzidas para o jogo).
- Animações: Mixamo (Adobe).
- Animação de morte: movimento de "Jason Voorhees Spear Head Knockdown Animation", de JasonKills — https://sketchfab.com/3d-models/jason-voorhees-spear-head-knockdown-animation-f626840e3fa547358e7a7153d9053a70 — licença CC-BY 4.0 (só o movimento de quem cai, convertido do esqueleto Unreal para o Y Bot com `scripts/retarget-unreal.mjs`; o personagem e a lança do arquivo não são usados).
- Mapa: "Geonosis Arena", de StrangeUsernames1 — https://sketchfab.com/3d-models/geonosis-arena-797d475ee192467399c0ee6ee15b41ed — licença CC-BY 4.0 (texturas reduzidas). A ilha gerada continua disponível com `?mapa=ilha`.
