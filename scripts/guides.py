from catalogue import *
def page(path,title,intro,body):
 s=head(get('fonctionnement.html'),title,intro,path)
 s=re.sub('<main .*?</main>',lambda m:'<main class="legal-page"><div class="legal-hero"><div class="eyebrow">PLACE LOCAL · CONSEILS PRATIQUES</div><h1>'+title+'</h1><p>'+intro+'</p></div><section class="legal-card pl-v2">'+body+'</section></main>',s,flags=re.S)
 put(path,s)
page('estimation.html','Combien vaut mon électroménager ?','Estimation gratuite à partir de prix demandés pour des appareils comparables. Aucun compte nécessaire.',"""<form id="estimate">
<div class="pl-related"><label>Type d’appareil<input required name="type" maxlength="45" placeholder="Lave-linge"></label><label>Marque<input required name="brand" maxlength="45"></label><label>Modèle<input name="model" maxlength="50"></label>
<label>Année d’achat<input type="number" min="1900" name="year" required></label><label>Prix d’achat (€)<input type="number" required min="1" step=".01" name="cost"></label><label>État<select name="state"><option>Fonctionnel</option><option>Fonctionnel avec défaut</option><option>À réparer</option><option>Pour pièces détachées</option><option>Reconditionné</option></select></label></div>
<label>Caractéristiques techniques<input name="spec" maxlength="180" placeholder="8 kg, largeur 60 cm, classe A"></label>
<details><summary>Ajouter des prix comparables</summary><p>Indiquez au moins trois prix hors livraison pour des appareils de modèle, d’âge, de capacité et d’état similaires. Séparez les montants par un espace.</p><input name="prices" aria-label="Prix relevés" placeholder="120 150 175" maxlength="150"></details><button class="pl-go">Estimer mon appareil</button>
<output role="status"></output><button type="button" class="pl-soft" hidden id="sellEstimate">Mettre mon appareil en vente gratuitement</button></form>
<script defer src="/assets/estimation.js"></script>""")
