# AI Agent Skills Installation Guide — Light Wars WebAR

This folder includes:
1. **5 Custom Project Skills** (`lightwars-*`) ready to drop into `.claude/skills/`, `.gemini/skills/`, or `.cursor/skills/`.
2. **CLI Commands** to install the highest-signal verified GitHub game-dev skill packs.

## Recommended GitHub Skill Pack Install Commands

```bash
# 1. Core Three.js r186+ skill pack (MIT)
npx skills add cloudai-x/threejs-skills

# 2. End-to-end Three.js game production, VFX kit, audio & canvas QA (MIT)
npx skills add majidmanzarpour/threejs-game-skills

# 3. Multi-engine game-dev skills including fps-shooter & Three.js r187 (Apache-2.0)
npx skills add gamedev-skills/awesome-gamedev-agent-skills

# 4. WebXR, Spatial Audio & Three.js Physics skills (MIT)
npx skills add cesartevisual/threejs-skills

# 5. Official Colyseus 0.18 Multiplayer Agent Skill (MIT)
npx skills add colyseus/skill
```

> **Collision Warning:** Do not install `full-stack-skills/threejs-skills` into the same directory as `CloudAI-X/threejs-skills`—both define identically named `threejs-animation` and `threejs-loaders` skills.
