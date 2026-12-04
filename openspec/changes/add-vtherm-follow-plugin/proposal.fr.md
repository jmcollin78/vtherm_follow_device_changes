# Proposition

> Traduction française de `proposal.md`. Le fichier canonique reste `proposal.md`
> (référencé par `openspec validate` et par `design.md` / `tasks.md`).

## Pourquoi

Versatile Thermostat détient aujourd'hui la politique « suivre le changement de température de
l'équipement » à l'intérieur de son core : le debounce de 5 s, la fenêtre de 15 s après un
arrêt, le budget partagé de 3 commandes induites — jamais restauré autrement que par un geste
utilisateur —, la détection d'écho et l'adoption du mode HVAC sont codés en dur dans
`thermostat_climate.py`, `underlyings.py` et `switch.py`. L'étude du core
(`follow-underlying-extraction-study.md`) a conclu que cette politique doit quitter le
core, et que le core ne doit conserver que le calcul de l'état effectif, les protections et la
commande vers l'équipement.

Les quatre contrats génériques nécessaires à ce déplacement sont déjà publiés dans `vtherm_api`
0.14.1 et déjà consommés par le core (demande externe, observation d'équipement, commande
externe, rapport de commande induite, suspension bornée de l'expiration de preset). Ce qui
manque, c'est le plugin qui porte la politique. Ce changement le crée, sous la forme d'une
intégration HACS autonome nommée `vtherm_follow_device_changes`, testable pendant que le core
conserve sa propre implémentation, et conçue pour que rien en elle ne dépende de la présence
de cette implémentation.

Les constantes du core n'ont jamais été paramétrables et leur interaction n'a jamais été
observable. Puisque la politique sort du core, elles deviennent de vrais réglages, et le plugin
peut montrer ce que ces réglages produisent avant qu'ils soient enregistrés, au lieu de laisser
l'utilisateur deviner.

## Ce qui change

**RUPTURE (visible pour l'utilisateur, acceptée) :** le switch de suivi passe de l'intégration
core à ce plugin. Il change de plateforme propriétaire tout en conservant son `entity_id`, donc
les automatisations existantes continuent de fonctionner sans modification. Un thermostat dont
le switch était actif conserve son état restauré ; un thermostat qui n'en a jamais eu en reçoit
un à l'arrêt. Tant que la version du core qui supprime son propre switch n'est pas publiée, les
deux entités coexistent ; celui du core doit être désactivé sur les installations de test et
utilisateur, ce qui est une contrainte d'installation et non une garde embarquée dans ce
plugin.

**Nouvelle intégration** `vtherm_follow_device_changes`, un composant personnalisé Home
Assistant publié via HACS, avec un config flow et deux formes d'entrée :

- une entrée **globale**, créée automatiquement par le config flow lorsqu'elle manque — jamais
  par l'installation : mettre en place l'intégration ne crée aucune entrée, donc une installation
  qui ne configure rien utilise simplement les valeurs par défaut internes. Le flux n'a plus de
  menu d'accueil : sur une installation vierge il crée cette entrée puis s'arrête, et à l'ajout
  suivant il ouvre directement le formulaire thermostat ;
- des entrées **dédiées** optionnelles, une par thermostat, qui remplacent intégralement les
  valeurs globales pour ce thermostat (aucun héritage partiel). Une entrée dédiée n'est créée
  qu'une fois l'entrée globale en place, puisqu'elle en est amorcée. Le thermostat visé doit être
  un thermostat **sur un climat** (régulation par vanne incluse) : un thermostat sur un
  interrupteur ou sur une vanne n'est pas sélectionnable, faute d'entités `climate` sous-jacentes
  à piloter.

La résolution est `dédiée` → `globale` → valeurs par défaut internes, de sorte qu'une valeur
effective existe toujours.

**Nouveaux réglages.** Chaque constante codée en dur dans le core devient un champ de
configuration déclaré, plus une période que le core n'a jamais eue, le tout validé par une
table de champs unique consommée par le config flow, le flux d'options et le chemin d'écriture
WebSocket :

| Réglage                          | Remplace                       | Défaut | Bornes                                  |
| -------------------------------- | ------------------------------ | ------ | --------------------------------------- |
| `candidate_delay_sec`            | debounce de 5 s                | 5      | 1 – 30 (30 s = limite du hold du core)  |
| `off_settle_delay_sec`           | fenêtre de 15 s après arrêt    | 15     | 0 – 120                                 |
| `max_induced_commands`           | budget partagé de 3            | 10     | 0 – 20                                  |
| `budget_reset_delay_sec`         | budget restauré par geste seul | 300    | 0 – 3600 (0 désactive la remise à zéro) |
| `ambiguity_step_ratio`           | tolérance d'ambiguïté d'un pas | 1      | 0 – 5                                   |
| `restart_candidate_on_duplicate` | doublon ignoré silencieusement | false  | —                                       |

Deux valeurs par défaut s'écartent volontairement de celles codées en dur par le core, parce
que le budget de 3 commandes induites s'est révélé trop restrictif en pratique — et parce qu'il
comptait la mauvaise unité :

- le budget par défaut est **10** au lieu de 3, afin qu'une session de suivi ordinaire — quelques
  corrections successives de consigne sur un équipement qui réagit avec retard — ne soit pas
  interrompue ;
- le budget est **restauré de lui-même** après une période configurable sans aucune commande
  induite (`budget_reset_delay_sec`, 300 s par défaut), au lieu de n'être restaurable que par un
  nouveau geste utilisateur. Un thermostat que l'utilisateur n'a pas touché depuis cinq minutes
  n'est pas dans une boucle : garder le budget consommé ne protège de rien et désactive
  silencieusement la fonction pour le reste de la journée.

L'unité comptée est la **demande induite**, et non la commande qu'une demande produit. Une
demande qui atteint plusieurs équipements coûte une seule unité, de sorte que le budget borne les
décisions prises par la politique et non la topologie de l'installation. La distinction se voit
sur une installation réelle : en comptant les commandes, un thermostat à quatre sous-jacents
dépensait quatre unités par changement suivi et affichait « Budget épuisé » après trois pressions
sur les flèches de consigne, avec un défaut de dix ; un thermostat à dix sous-jacents aurait été
coupé dès la première pression.

La remise à zéro ne restaure que le budget : elle ne jette aucune décision en attente, elle n'est
pas déclenchée par les commandes de l'utilisateur, et un délai de 0 rétablit le comportement du
core — le budget n'est alors restauré que par un geste utilisateur.

**Le budget est visible là où il se consomme.** Une entrée refusée faute de budget, ou une
fonctionnalité qui cesse de suivre au bout d'un moment, ne se diagnostique que si le compteur est
affiché : le budget est donc publié à côté de la trace, sous son propre attribut du thermostat, et
le widget de la vue d'ensemble affiche la consommation rapportée au maximum en la marquant épuisée
quand elle l'est. L'état publié porte les comptes bruts et un drapeau d'épuisement, jamais un
reste : la politique tolère un dépassement borné, donc un reste soustrait pourrait devenir négatif
et aucun affichage ne doit pouvoir le montrer.

**Le budget dit aussi quand il revient.** Un compte de ce qu'il reste répond à « ce changement
peut-il être suivi ? » mais pas à « quand le suivi fonctionnera-t-il de nouveau ? », qui est la
question que pose un budget épuisé. L'état publié porte donc également l'instant de la prochaine
restauration par inactivité — un instant et non une durée restante, car une durée est déjà périmée
au moment où l'état est lu — et le widget décompte jusqu'à cet instant en minutes entières,
rafraîchi par sa propre horloge et non seulement quand une décision est prise. Quand aucune
fenêtre n'est armée, le champ est absent et aucun décompte n'est affiché, plutôt qu'un zéro qui se
lirait comme « expiré ».

**Nouveau switch par thermostat**, créé pour chaque `thermostat_over_climate` dès que
l'intégration est installée, rattaché à l'appareil du VTherm, à l'arrêt par défaut, et
restaurant son état. Il adopte l'`entity_id` historique du switch du core via le registre des
entités plutôt que de le recalculer, ce qui préserve un renommage effectué dans Home Assistant.

**Nouveau moteur de politique.** Le plugin implémente les règles de suivi au-dessus des
contrats publiés : filtrage d'écho et d'ambiguïté sur `last_sent_temperature`, transitions
réellement compilées pour les modes HVAC, alignement entre équipements, fenêtre post-arrêt
calculée depuis `last_off_sent_at`, debounce borné et protégé contre l'expiration de preset, et
budget de commandes compté après envoi, restauré par un geste utilisateur ou par une période
configurable sans aucune commande induite. Il n'écrit jamais dans un cache du core et ne
recalcule jamais l'état effectif.

**Nouvelles contributions au dashboard.** Une carte de configuration dans `vtherm_dashboard`
(trois réglages par ligne, actions d'enregistrement et d'annulation alignées à droite) et, en
bas de cette carte, un schéma pédagogique figé, calculé à partir des valeurs du brouillon : les
remontées de l'équipement en flèches montantes, les commandes envoyées en flèches descendantes
avec le compteur de budget, et un verdict par événement (`echo`, `delayed`, `applied`,
`blocked`, `ambiguous`, `ceiling`). La même carte est contribuée aux deux portées offertes par
le dashboard : la configuration d'un thermostat affiche les valeurs centrales héritées en
lecture seule, permet de les copier dans une configuration dédiée, et demande confirmation
avant de supprimer cette seule configuration dédiée pour revenir aux valeurs centrales en
vigueur. La **configuration centrale**, dans le groupe des fonctionnalités optionnelles, édite
l'entrée globale sans offrir de bascule de portée. Les commandes de configuration sont
réservées aux administrateurs et distinguent la persistance de l'application à chaud.

**Nouvelle trace de décision**, bornée en mémoire, publiée comme attribut du thermostat pour que
le widget d'aperçu montre les verdicts réels. Ce sont des données du plugin, et non une
résurrection du bloc de diagnostic de suivi du core.

**Hors périmètre :** retirer la politique du core ; migrer l'état historique du switch depuis un
core qui le détient encore ; modifier `vtherm_dashboard` en dehors des contributions propres au
plugin ; changer un contrat `vtherm_api`.

## Capacités

### Nouvelles capacités

- `follow-configuration` : le modèle d'entrée à deux formes (défauts globaux, surcharge dédiée),
  la table de champs partagée, les règles de validation et l'ordre de résolution.
- `follow-activation` : le switch par thermostat, son éligibilité, son rattachement à
  l'appareil, son adoption de l'`entity_id` depuis le registre, son comportement de restauration
  et sa fonction de portillon d'activation par thermostat au-dessus de la configuration.
- `follow-policy` : les règles de décision appliquées aux changements observés sur les
  équipements — filtrage d'écho et d'ambiguïté, admission des modes et des consignes, le
  debounce, la fenêtre post-arrêt, le budget de commandes induites et sa remise à zéro par
  inactivité, le réarmement de l'intention et la coordination avec le preset temporisé.
- `follow-observability` : la trace de décision bornée, sa publication comme attribut du
  thermostat, et le widget qui montre les verdicts réels dans le dashboard.
- `follow-config-card` : la carte de configuration contribuée au dashboard — à la configuration
  d'un thermostat et à la configuration centrale, avec trois réglages par ligne, actions
  d'enregistrement et d'annulation alignées à droite — et le schéma pédagogique figé dessiné en
  son bas à partir des valeurs du brouillon, avec son vocabulaire de verdicts.

### Capacités modifiées

Aucune : ce dépôt ne contient encore aucune capacité, et aucune spec existante ne change.

## Impact

- **Nouveau code :** `custom_components/vtherm_follow_device_changes/` (config flow, store de
  configuration, table de champs, manager, factory, plateforme switch, trace de décision, chemin
  d'écriture WebSocket, traductions FR/EN) et `ui/` (sources TypeScript, build vers `www/`).
- **Dépendances :** `versatile_thermostat` (dépendance dure, pour la factory de feature manager),
  `vtherm_api >= 0.14.1` (observation, demande, rapport de commande, commande externe,
  suspension de preset), `http` et `vtherm_dashboard` uniquement en `after_dependencies`.
- **Registres Home Assistant :** le plugin crée une entité par thermostat éligible et **adopte**
  un `entity_id` existant — une mutation de registre qui doit être idempotente et ne doit jamais
  prendre l'identifiant d'une autre entité.
- **Couplage au core :** le plugin n'utilise que les protocoles publics. Il ne lit aucun attribut
  privé du core et continue de fonctionner quand la politique du core et son bloc de diagnostic
  sont supprimés.
- **Dashboard :** une nouvelle contribution `thermostat_config`, une nouvelle contribution
  `general_config` et un `thermostat_widget` ; le widget natif `core_sync_temp` n'est pas touché,
  et ce plugin n'en dépend pas.
- **Tests :** nouvelle suite Python pour la table de champs, la résolution, l'identité du switch
  et le moteur de politique, plus une suite UI pour la carte, le schéma de scénario et
  l'alignement calculé des actions.
