/**
 * Image de fond du héros « À propos ».
 *
 * La photo est au format large (1752×897, ratio ~1,95:1), déjà composée
 * pour un bandeau : la praticienne à droite, un aplat de fond dégradé à
 * gauche qui laisse la place au texte.
 *
 * Cadrage : ancré en haut (`top`) côté vertical, car le sommet de la
 * chevelure touche quasiment le bord de la photo — un centrage vertical
 * couperait la tête sur un bandeau plus large que l'image. Le recadrage
 * retire au besoin un peu de bas de blouse, sans conséquence.
 *
 * Pas d'effet de parallaxe ici : image statique, simple `object-cover`.
 */
export default function HeroParallaxe() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/apropos/hero-soignants.jpg"
      alt="Une médecin souriante, stéthoscope autour du cou, consultant son téléphone"
      className="absolute inset-0 h-full w-full object-cover object-[75%_top] md:object-[68%_top]"
      width={1752}
      height={897}
      fetchPriority="high"
    />
  );
}
