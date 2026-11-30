/**
 * A ARENA: o campo de força invisível.
 *
 * Quem encosta no limite da arena leva um choque e é arremessado para dentro.
 * Tudo aqui pode ser ajustado sem mexer no código.
 */
export const ARENA = {
  /** Raio (m) do círculo jogável, a partir do centro do mapa (0, 0). */
  radius: 270,
  /** Velocidade horizontal (m/s) do arremesso, para dentro da arena. */
  knockbackSpeed: 42,
  /** Impulso para cima (m/s) do arremesso. */
  knockbackLift: 13,
  /** Tempo (s) sem controle depois do choque (o personagem fica convulsionando/caído). */
  stunTime: 1.5,
  /** Atrito (1/s) do corpo jogado no chão — quanto maior, mais cedo ele para. */
  groundDrag: 1.3,
  /** Dano por choque (0 = sem dano). A vida aparece na tela. */
  shockDamage: 5,
  /** Distância (m) em que o zumbido elétrico do campo começa a ser ouvido. */
  humDistance: 22,
  /** Mostra o círculo da arena no minimapa (o campo em si é sempre invisível). */
  showOnMinimap: true,
};
