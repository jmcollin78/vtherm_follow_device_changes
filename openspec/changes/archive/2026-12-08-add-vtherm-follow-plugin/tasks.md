# Tasks

## 1. Repository skeleton and integration manifest

- [x] 1.1 Create `custom_components/vtherm_follow_device_changes/` with `__init__.py`, `const.py` (domain constant only for now), `manifest.json`, and `translations/en.json` + `translations/fr.json`; verify with `python -c "import json;json.load(open('.../manifest.json'))"` and that both translation files are valid JSON with the same key set.
- [x] 1.2 Set `manifest.json` to `dependencies: ["versatile_thermostat"]`, `after_dependencies: ["http", "vtherm_dashboard"]`, `requirements: ["vtherm_api>=0.14.1"]`, `config_flow: true`, `integration_type: "service"`, `iot_class: "calculated"`, and a version; verify by loading the integration in a test instance with the dashboard absent — setup succeeds and no error mentions a missing dashboard.
- [x] 1.3 Add `hacs.json` and confirm the packaged archive would include `custom_components/` plus the built `www/` bundle; verify by listing the archive contents of a local test build.

## 2. Declared field table and configuration store

- [x] 2.1 Declare `CONFIG_FIELDS` (ordered tuple of key/kind/min/max/step/unit) and `DEFAULT_OPTIONS` in `const.py` for the six settings, with `candidate_delay_sec` bounded at the 30 s preset-expiration hold limit and a period of zero allowed to disable the budget reset; verify with a unit test asserting the order, the default of every field, and that every default satisfies its own bounds.
- [x] 2.2 Implement `config_store.py`: `find_entries`, `resolve_effective` (dedicated → global → defaults, no per-key fallback), `validate_values` (unknown key, invalid type, out of range, reporting every faulty key), `build_entry_data`, `make_dedicated_entry` seeded from the effective values (global settings when one exists, built-in defaults otherwise); verify with unit tests for: dedicated fully replaces global, fallback to defaults with no entry, seeding works with the built-in defaults when no global entry exists (the store stays callable that way; the *flow* is what refuses to create a dedicated entry without a global one, see 11.3), two faulty keys both reported, unknown key refused, and no partial inheritance.
- [x] 2.3 *(menu half superseded by section 11)* Implement `config_flow.py`: `async_step_user` as a routing step — a menu dispatching to `async_step_default_settings` (creating the global entry when none exists, fixed installation-wide unique id, abort when configured) or to `async_step_thermostat` (a climate entity selector rejecting a non-thermostat target, one dedicated entry per thermostat) while the global entry does not exist, and opening `async_step_thermostat` directly once it exists, so no entry point click can abort, setting the integration up never creating an entry; `async_step_reconfigure` preserving the target, and the options flow built from `CONFIG_FIELDS`; verify with config-flow unit tests for the menu, the direct thermostat form once the global entry exists, a dedicated entry added while the global one exists, first install, no duplicate global entry, duplicate dedicated entry abort, invalid target, and reconfigure preserving the target.
- [x] 2.6 Restrict the target of a dedicated entry to a thermostat the policy can drive: refuse a thermostat over a switch and a thermostat over a valve at the target field, and accept a valve-regulated thermostat over a climate; verify with config-flow unit tests for the three cases, the refusal creating no entry, and the refusal message naming the unsupported type.
- [x] 2.4 Add an options form test asserting each rendered field carries the declared bounds, step, unit and order, so the form cannot drift from the validator; verify the test fails if a bound in `CONFIG_FIELDS` is changed without changing the form.
- [x] 2.5 Add tests asserting entry data wins over obsolete stored options for the same key.

## 3. Thermometer switch, eligibility and identity adoption

> **Terminé le 2026-12-03 — 6/6 tâches vérifiées, 27 tests dédiés.**
>
> La suite complète passe : **102 tests**. Chaque tâche est couverte par des
> tests dans `tests/test_registry.py` (26) et `tests/test_switch_gate.py` (5, pour
> 3.6). La robustesse a été contrôlée par mutation : supprimer le report
> d'adoption fait échouer 5 tests, court-circuiter la gate du switch en fait
> échouer 3.
>
> Deux invariants supplémentaires ont été implémentés pendant ce lot, parce que
> sans eux le code ne tenait pas ses promesses :
> * le retry est **borné** (`ADOPTION_RETRY_MAX_ATTEMPTS = 5`) et ne s'empile pas
>   sur un même thermostat, sinon un identifiant pris par un tiers planifierait un
>   timer pour la vie de l'installation ;
> * l'**unload annule les retries en attente**, faute de quoi un timer expirant
>   après le démontage recréerait une entité d'une intégration qui s'en va.
>
> Deux défauts de la session précédente ont été corrigés en passant :
> `registry.py` avait perdu `ensure_all_entities` et `async_remove_controls`
> (import cassé dans `switch.py` et `__init__.py`), et le stub `ExtraStoredData`
> manquait dans `conftest.py`.

- [x] 3.1 Implement `registry.py` eligibility plus `prepare_entity_ids`, which resolves a target identifier (historical identifier found in the live and deleted registry entries on the thermostat device, else a fresh slug), pre-registers the entity under the entry hosting its switch (the thermostat's dedicated entry when loaded, else the global entry) with a suggested object id and the thermostat's device, then renames it to the target and stores an adoption flag; verify with tests for: existing identifier adopted, user-renamed identifier preserved, adoption idempotent across repeated runs, and never accepting a platform-suffixed identifier.
- [x] 3.2 Implement the deferral path: when the historical identifier is still owned by the previous implementation, create no entity, schedule a retry, and retry successfully once the identifier is free; verify with a test that simulates the identifier becoming free and asserts the switch appears with the exact target identifier and that no suffixed duplicate was ever created.
- [x] 3.3 Implement the conflict path: when the target identifier belongs to an unrelated entity, setup fails for that thermostat with an explicit error and leaves the other entity untouched; verify with a test asserting the error message identifies the conflicting entity.
- [x] 3.4 Implement `entity.py` and `switch.py`: one switch per eligible thermostat created at install without any dedicated entry, attached to the thermostat device, `entity_category` config, off when new, restoring via stored data → dedicated-entry seed → last state of the adopted identifier → off; verify with tests for a fresh switch being off, a restored switch staying on, and the switch being attached to the thermostat device rather than the integration's.
- [x] 3.5 Add eligibility tests: a thermostat over a climate gets a switch (valve regulation included); a thermostat over a switch and a thermostat over a valve get none; a thermostat created after installation gets its switch without reinstalling; a thermostat deleted or reconfigured to an incompatible type loses its switch while the others keep theirs.
- [x] 3.6 Wire the switch to the policy gate: turning it off stops the policy and discards a pending decision without touching the stored configuration, turning it on resumes with the effective configuration; verify with a test asserting the dedicated entry is unchanged across an off/on cycle.

> **Révision du 2026-12-04 — l'entrée globale devient optionnelle, le switch est hébergé.**
>
> Le lot 3 avait été conçu autour d'une entrée globale créée au premier démarrage,
> et donc d'un switch toujours porté par elle. Ce modèle ne tenait pas : il
> obligeait à créer une entrée que l'utilisateur n'avait pas demandée, il
> empêchait de configurer un seul thermostat sans adopter des réglages
> d'installation, et il rendait la suppression de l'entrée globale destructrice
> pour tous les switchs. Les corrections suivantes ont été appliquées :
> * `__init__.py` ne crée plus aucune entrée ; l'entrée globale n'existe que si
>   l'utilisateur la crée depuis le flux de configuration ;
> * `registry.hosting_entry` choisit l'entrée qui porte le switch — l'entrée
>   dédiée du thermostat si elle est chargée, sinon l'entrée globale, sinon
>   aucune — et une passe de réconciliation (`_async_reconcile`, sous
>   `DATA_RECONCILE_LOCK`) déplace les switchs quand une entrée apparaît, est
>   rechargée ou disparaît ;
> * `make_dedicated_entry` sème depuis les valeurs effectives (globales si
>   l'entrée existe, défauts sinon) : `ERR_NO_GLOBAL_ENTRY` et le refus
>   `no_global_entry` sont supprimés ;
> * `entity.py` ne construit plus de `DeviceInfo` : le switch affecte
>   `Entity.device_entry` à partir du device réel du thermostat, sinon
>   l'entrée du plugin créerait un device concurrent (règle consignée dans les
>   pièges du dépôt cœur) ;
> * `eligible_thermostats` identifie un thermostat par `entry.entry_id`, qui est
>   bien son `unique_id` côté cœur ;
> * `prepare_entity_ids` **reprend** désormais le switch historique laissé par
>   l'implémentation précédente (ligne de registre réécrite en place) dès lors
>   qu'il ne publie plus d'état et que son entrée thermostat n'est pas en cours
>   d'installation ; dans ce dernier cas seulement, la création est reportée.
>
> Les spécifications `follow-configuration` et `follow-activation`, la conception
> (§ 7, § 8, § 14, risques, questions ouvertes), la proposition et les tâches
> ci-dessus ont été réalignées sur ce modèle.

## 4. Policy engine

> **Terminé le 2026-12-03 — 13/13 tâches vérifiées, 56 tests dédiés.**
>
> La suite complète passe : **158 tests**. Les treize tâches sont couvertes par
> `tests/test_policy.py`, qui suit l'ordre des tâches (4.1 → 4.13) pour qu'un
> échec désigne directement la tâche fautive. Trois fichiers sont apparus :
> `factory.py` (éligibilité et enregistrement idempotent), `manager.py` (le
> moteur, ~900 lignes) et les constantes de verdict dans `const.py`.
>
> Le moteur ne garde **que quatre états** : le candidat en attente, le budget,
> le dernier verdict et le sink de trace. Tout le reste est relu du thermostat à
> chaque rapport (modes effectif et demandé, bornes, pas, diagnostics,
> `accepts_external_demands`). C'est ce qui rend une décision purement
> synchrone : elle ne peut pas attendre le debounce, donc un rapport tardif voit
> toujours l'état réel et non un instantané périmé. Le debounce lui-même ne
> décide rien ; il rappelle `_async_apply_candidate`, qui revalide tout depuis
> zéro avant de soumettre.
>
> Un seul chemin mène à une demande : `_async_submit`, qui contient ses
> exceptions et traduit chaque statut du contrat en verdict. Les six autres
> sorties (écho, ambiguïté, hors bornes, fenêtre post-off, budget épuisé, mode
> non aligné) sortent **avant** la soumission, donc un refus ne peut jamais
> passer pour une application.
>
> Trois défauts trouvés en écrivant les tests, corrigés dans le lot :
> 1. `ineligibility_reason` refusait en plus un thermostat dont la liste
>    d'équipements était vide. Cette règle n'était pas dans la spec et refusait
>    un thermostat pas encore initialisé, que le core aurait dû réévaluer plus
>    tard ; elle est supprimée — le seul critère est le type de thermostat, fait
>    stable de l'entrée.
> 2. Le test « ne lit pas de drapeau de recalibration » cherchait la sous-chaîne
>    dans le source et attrapait la phrase qui **explique** la fenêtre aveugle
>    acceptée. Il analyse maintenant l'AST : ce sont les identifiants qui
>    comptent, pas la prose.
> 3. Le faux `HomeAssistant` de `conftest.py` enregistrait les coroutines sans
>    les planifier, et les tests qui n'appelaient pas `async_drain` laissaient
>    des coroutines non attendues (avertissements `RuntimeWarning`). Une purge
>    en fin de fixture les ferme, sans masquer la moindre erreur : toute
>    coroutine qu'un test draine reste exercée pour de vrai.
>
> Les invariants que la suite tient désormais : l'écho exact et l'ambiguïté
> d'un pas ne produisent jamais de demande ; un rapport identique ne repousse
> pas l'échéance ; une révision d'intention déplacée transforme le candidat en
> `dropped` ; le budget ne compte que les commandes réellement émises par ce
> plugin ; une commande utilisateur réarme et jette le candidat, un cycle du
> switch non ; et une exception dans le handler ne remonte jamais au thermostat.

- [x] 4.1 Implement `factory.py` and the manager lifecycle: `name`, `supports` (thermostat over a climate only), `create`, `post_init`, and registration that is skipped when a manager of the same name already exists; verify with a test asserting registration happens once across a reload and that unsupported thermostats get no manager.
- [x] 4.2 Implement observation intake: act only on a real delivered transition between two usable states, ignore the initializing state, restored states, unavailable states and disappearance, and discard the pending candidate when the equipment disappears or becomes unavailable; verify with unit tests for each of those five cases.
- [x] 4.3 Implement the echo and ambiguity filters: an equal setpoint is an echo, a setpoint within `ambiguity_step_ratio` steps of the last sent one is ambiguous, the step comes from the equipment with the thermostat step as fallback, a ratio of zero keeps only the exact echo, and a first report without a reference is admissible; verify with unit tests including a zero-ratio case and a fallback-step case.
- [x] 4.4 Implement candidate validation: finite number only, refused outside the thermostat bounds, and a refusal leaves the pending state untouched; verify with unit tests for a non-finite value and an out-of-bounds value.
- [x] 4.5 Implement the post-off window from `last_off_sent_at` and `off_settle_delay_sec`, ordering-independent (a setpoint reported before the off report is also ignored), inactive at zero, and not triggered by the thermostat merely being off; verify with unit tests for those four behaviours.
- [x] 4.6 Implement the debounce: apply after `candidate_delay_sec`, do not restart on a repeated identical report, restart on a different value, drop the candidate when the intention revision moved, and submit the demand with `as_manual_gesture=True` and `echo_of_device_state=True`; verify with a fake-clock test asserting the deadline, the no-restart case, the replacement case, and that an adopted value is recorded as present so it is not sent back.
- [x] 4.7 Implement the timed-preset hold around the debounce: acquire the hold while the candidate is pending, release it when the candidate is decided, dropped or replaced, and proceed without it when the hold is unavailable; verify with a test asserting the hold is released in all three paths and that an expiration falling inside the debounce is not processed before the decision.
- [x] 4.8 Implement HVAC-mode adoption: only for a mode differing from both effective and requested mode and offered by the thermostat, requiring every other equipment to report the effective mode, refusing a mode forced by a protection, and discarding pending setpoint candidates on adoption; verify with unit tests for the aligned case, the misaligned case, the single-equipment case, the protection-forced case and the mode not offered.
- [x] 4.9 Implement mixed-report ordering: the mode is evaluated before the setpoint and a refused mode does not prevent the setpoint from being evaluated; verify with a unit test on a single report carrying both changes.
- [x] 4.10 Implement the after-send budget on the command-sent hook, bounded by `max_induced_commands`, shared per thermostat, counted in **demands** rather than in the commands a demand produces (superseded by 12.1), not counting unsent commands, not counting ordinary thermostat commands, and reporting the ceiling reason; verify with unit tests for a budget of one, a budget of zero, an unsent command consuming nothing, and a user command not being blocked by an exhausted budget.
- [x] 4.11 Implement intention rearming on the external-command hook: a user-sourced command discards pending decisions and restores the budget, an internal operation does not, and an on/off cycle of the switch does not restore the budget; verify with unit tests for those three cases.
- [x] 4.12 Implement failure containment: an exception or a timeout in the observation handler is logged and leaves the thermostat's own behaviour unaffected; verify with a test injecting a raising handler and asserting the thermostat still processes its cycle.
- [x] 4.13 Add a test asserting the policy takes no decision while the thermostat reports `accepts_external_demands == False`, and that it never reads a recalibration flag to compensate.

## 5. Decision trace and WebSocket configuration API

- [x] 5.1 Implement `trace.py`: a bounded `deque` keeping the most recent entries, each with the equipment, observed value, verdict and reason, with a closed verdict vocabulary defined once in `const.py`; verify with a unit test asserting the size never exceeds the maximum and that the most recent entries are kept.
- [x] 5.2 Publish the trace as a thermostat attribute under this integration's own key while the switch is on, and publish nothing while it is off; verify with tests for both states and an assertion that the attribute key is not a key of the thermostat integration.
- [x] 5.3 Publish the trace without impersonating the removed core diagnostics block; verify by asserting the plugin never writes the core tracking attribute name, and that the integration works with the core block absent.
- [x] 5.4 Implement `websocket.py` on top of `config_store`: read the effective configuration with its scope, and write validated changes that refuse an unknown key or an out-of-range value, reporting every faulty key without writing anything; verify with unit tests asserting a refused write leaves the entry unchanged.

> **Terminé le 2026-12-03 — 4/4 tâches vérifiées, 36 tests dédiés.**
>
> La suite complète passe : **195 tests**. Les quatre tâches sont couvertes par
> `tests/test_trace.py` (21, tâches 5.1 → 5.3) et `tests/test_websocket.py` (15,
> tâche 5.4), dans l'ordre des tâches pour qu'un échec désigne la tâche fautive.
> Deux fichiers sont apparus : `trace.py` (le propriétaire des données) et
> `websocket.py` (la surface de la carte).
>
> **La trace est bornée par construction, pas par discipline.** `DecisionTrace`
> tient un `deque(maxlen=…)` : une entrée de trop évince la plus ancienne, il
> n'existe aucun chemin de code qui puisse dépasser `TRACE_MAX_ENTRIES`. Un
> `maximum` inférieur à 1 est refusé à la construction, parce qu'une trace de
> taille nulle serait un piège silencieux — l'attribut existerait et serait
> toujours vide. Le vocabulaire des verdicts est fermé : `append` refuse un
> verdict inconnu, ce qui empêche une chaîne libre d'entrer dans les données et
> donc dans les traductions de la carte. Les six verdicts « ignoré » restent
> distincts (écho, ambiguïté, hors bornes, fenêtre post-off, budget, mode
> refusé) plutôt que fusionnés en un seul : c'est précisément ce que
> l'utilisateur vient lire dans la trace pour comprendre pourquoi rien ne s'est
> passé.
>
> **La publication est conditionnée au switch, sans exception.** La trace vit
> sous `vtherm_follow_device_changes_trace`, une clé propre au plugin, et n'est
> publiée que si `self.enabled` est vrai ; sinon `add_custom_attributes` ne pose
> rien du tout. Le test le vérifie dans les deux états, et un second test analyse
> l'AST de `manager.py` pour prouver que `underlying_temperature_tracking` — le
> nom du bloc de diagnostic supprimé du core — n'est jamais écrit : ce sont les
> identifiants qui comptent, pas la prose, et un commentaire qui mentionne le nom
> ne doit pas suffire à faire échouer la vérification.
>
> **La trace se rafraîchit d'elle-même, une fois par cycle.** Sans impulsion, un
> verdict n'apparaîtrait qu'au prochain cycle du thermostat, donc potentiellement
> jamais si rien d'autre ne bouge. `_record` demande
> `async_request_state_refresh()` après un verdict retenu, mais **coalescé** :
> un drapeau `_refresh_scheduled` garantit une seule demande par tour de boucle,
> même quand un rapport produit plusieurs décisions. L'appel est contenu dans un
> `try/except` : une demande de rafraîchissement qui échoue ne doit jamais
> remonter dans le hook d'observation du thermostat. Un test vérifie qu'un
> `async_request_state_refresh` qui lève ne casse rien, et un autre qu'un seul
> rapport produisant un verdict ne déclenche qu'**une** demande.
>
> **La surface WebSocket ne décide rien elle-même.** Les deux commandes
> (`vtherm_follow_device_changes/config/get` et `/config/save`) délèguent à
> `config_store` : lecture par `resolve_effective` (qui rend déjà les valeurs, la
> portée et l'entrée propriétaire), écriture par `apply_values`. La commande
> d'écriture valide la cohorte entière **avant** d'écrire quoi que ce soit et
> renvoie **toutes** les clés fautives dans un seul message, pour qu'une saisie
> à plusieurs erreurs ne se corrige pas une erreur à la fois. Un refus renvoie
> quand même les valeurs courantes et la portée : la carte se redessine sur ce
> que le thermostat utilise réellement, jamais sur un brouillon optimiste.
>
> Trois points de conception méritent d'être notés :
> 1. **La défense en profondeur est réelle, et testée à chaque étage.** Le
>    handler valide avant d'appeler le store ; le store valide à nouveau et lève
>    `ConfigStoreError`. Une mutation qui désactive la validation du store fait
>    échouer `test_a_refused_write_leaves_the_entry_untouched` ; un test dédié
>    dans `test_websocket.py` écrit **directement** par le store une cohorte que
>    le handler aurait refusée, et vérifie que rien ne passe. Sans cela, la
>    garde du handler aurait pu masquer un store permissif pendant des mois.
> 2. **L'enregistrement est idempotent.** `async_register_commands` est protégé
>    par un drapeau dans `hass.data[DOMAIN]`, parce qu'il est appelé depuis
>    `async_setup_entry`, donc à chaque rechargement. Sans la garde, un
>    rechargement dupliquerait les commandes et la seconde réponse écraserait la
>    première. Le test appelle deux fois et compare l'ensemble des commandes.
> 3. **Le stub WebSocket de `conftest.py` a dû devenir fidèle.** Il se contentait
>    d'enregistrer le corps du handler sans jamais l'exécuter ;
>    `async_response` rendait `None`, ce qui faisait perdre les attributs posés
>    par `websocket_command` et rendait le module impossible à importer. Il
>    reproduit maintenant les trois décorateurs réels (`_ws_schema`,
>    `_ws_command`, passage direct pour `require_admin`) et `async_response`
>    rend la coroutine, ce qui laisse les tests l'attendre pour de vrai plutôt
>    que de constater qu'elle a été enregistrée.
>
> Un seul test a dû être écrit deux fois : la trace par défaut (`maximum=10`)
> ne peut pas contenir les douze verdicts du vocabulaire fermé, donc le test qui
> les énumère construit `DecisionTrace(maximum=len(VERDICTS))`. Ce n'est pas un
> défaut du code : c'est la preuve que la borne est bien appliquée.
>
> Prochain lot : la capacité 6 (contributions au tableau de bord — `ui/`, le
> widget et la carte de configuration), qui dépend de la surface WebSocket
> livrée ici.

## 6. Dashboard contributions: widget and configuration card

> **Terminé le 2026-12-03 — 11/11 tâches vérifiées, 80 tests dédiés.**
>
> La suite complète passe : **195 tests Python** et **80 tests UI** (`vitest`),
> plus `tsc --noEmit` sans erreur. Le bundle est produit à
> `custom_components/vtherm_follow_device_changes/www/vtherm-follow-device-changes.js`
> (75,6 kB, 21,75 kB gzip, 39 modules). Cinq suites couvrent la capacité, dans
> l'ordre des tâches : `plugin.test.ts` (9, tâches 6.1 et 6.2),
> `widget.test.ts` (11, tâche 6.2), `config-card.test.ts` (20, tâches 6.3 → 6.5
> et 6.11), `scenario.test.ts` (23, tâche 6.6) et `diagram.test.ts` (17, tâches
> 6.7 → 6.10).
>
> **La carte possède sa propre barre d'action.** Elle déclare
> `save_actions: "component"` : les valeurs qu'elle écrit sont les entrées du
> plugin, pas les options du thermostat, et l'écriture porte une *portée* que le
> brouillon du tableau de bord ne connaît pas. Un brouillon partagé aurait donc
> envoyé au core des clés qui ne lui appartiennent pas.
>
> **Le schéma est une fonction pure du brouillon.** `scenario.ts` reproduit
> l'ordre de décision de `manager.py` — écho, ambiguïté, fenêtre après
> extinction, budget épuisé, application — sans lire d'historique, sans appeler
> `callWS`, sans rejouer une décision enregistrée. C'est ce qui rend le dessin
> vrai sur un thermostat qui n'a jamais décidé, et identique à chaque rendu des
> mêmes valeurs (deux tests l'affirment).
>
> **L'absence de l'attribut porte le sens.** La trace n'est publiée que switch
> allumé : attribut **absent** = politique éteinte, attribut **présent et vide**
> = allumée, rien décidé encore. Le widget distingue les deux, et n'affiche
> jamais un `0` que personne n'aurait enregistré.
>
> Quatre défauts trouvés en écrivant les tests, corrigés dans le lot :
> 1. Le premier modèle de scénario faisait produire une commande **de plus** par
>    le doublon, et évaluait l'ambiguïté après lui. Réordonné sur l'ordre réel du
>    manager et corrigé par `armingIndices()` : un doublon réarmé **déplace** une
>    commande, il n'en ajoute pas.
> 2. Le drapeau « délai au-delà de la limite de maintien » était **inatteignable** :
>    la valeur était écrêtée à 30 s avant d'être dessinée. `DELAY_DRAWING_MAX_SEC`
>    (60 s) laisse dessiner la valeur réelle et la signaler — c'est tout l'intérêt
>    du contrôle.
> 3. Le test de la fenêtre après extinction ne pouvait pas passer : toutes ses
>    observations tombaient dans la fenêtre de 15 s. Un rapport à 41 s rend la
>    fenêtre observable.
> 4. `styleTextOf` ne lisait que les `<style>` : Lit 3 applique ses styles dans une
>    feuille adoptée. Le test d'alignement passait donc sur une chaîne vide. Il
>    lit maintenant `shadowRoot.adoptedStyleSheets` — l'assertion est devenue
>    réelle.
>
> **Une assertion négative doit être prouvée.** Deux tests ne vérifient qu'une
> absence (« aucune couleur littérale », « aucun texte en dur ») et il est très
> facile de les écrire de sorte qu'ils ne voient rien. Ils ont donc été éprouvés
> en injectant la faute : `Hello there` dans le dessin, `stroke="#ff0000"` sur un
> trait, la règle `justify-content: flex-end` retirée, la grille remplacée par un
> `auto-fill`. Les quatre tests échouent alors, et repassent une fois la source
> restaurée. Le balayage des littéraux a d'ailleurs dû être réécrit pour cela :
> la première version prenait les corps de fonctions fléchées pour du texte.
>
> `6.5` est tenu au mot : l'alignement est lu dans la **déclaration**
> (`justify-content: flex-end` sur `.card-actions`, `margin-right: auto` sur
> `.danger`) et non dans l'ordre des enfants, puis éprouvé en supprimant la
> règle. `6.4` de même sur `repeat(3, minmax(0, 1fr))` et sur les deux
> `@container` qui réduisent à deux puis une colonne.
>
> Prochain lot : la capacité 7 (branchement de `__init__.py`, chemin statique du
> bundle et déclaration au tableau de bord).
>
> **Ajout du 2026-12-04 — la carte manquait sa moitié centrale.** Le plugin
> n'offrait qu'une section dans la configuration d'un thermostat, alors que
> `vtherm_pellet_stove` et `vtherm_heating_failure_detection` en offrent aussi une
> dans la configuration centrale. Les réglages globaux n'étaient donc atteignables
> qu'en passant par un thermostat, ce qui n'a aucun sens pour une valeur qui
> s'applique à tous : la tâche `6.3a` comble cet écart, et la note de la capacité
> reste à 11/11 pour le lot d'origine — `6.3a` est comptée à part.

- [x] 6.1 Set up `ui/` with `package.json` (`@vtherm/dashboard-sdk`, `lit`, `vite`, `vitest`, `happy-dom`), `vite.config.ts` building into `../custom_components/vtherm_follow_device_changes/www/`, `tsconfig.json`; verify `npm run typecheck` and `npm run build` succeed and the bundle appears at the expected path.
- [x] 6.2 Implement `ui/src/main.ts` with the `thermostat_widget` contribution showing the recent verdicts, visible only when the switch is on, with an explicit empty state instead of a fabricated value; verify with component tests for the visible case, the hidden case and the empty state (absent ≠ zero).
- [x] 6.3 Implement the `thermostat_config` contribution in `ui/src/config-card.ts`: draft seeded from the effective values with the scope shown, discard restoring them, save sending only the dirty fields, and a refused save keeping the draft and marking the field; verify with component tests for each of those four behaviours.
- [x] 6.3a Contribute the same card to the central configuration: add the `general_config` entry in `ui/src/main.ts` (optional-features group, `save_actions: "component"`, placement last), make `ui/src/config-api.ts` accept an absent thermostat, and give `ui/src/config-card.ts` a central mode — empty identifier reads and writes the global entry, states the scope, draws no scope action and stays read-only when no global entry exists; verify with a registration test (one `general_config` entry under the plugin id, in the optional-features group) and with card tests for the central read, the central save reaching the global entry and the read-only case.
- [x] 6.4 Implement the three-per-row grid in the card body, in declared field order, collapsing to two then one column on a narrow container; verify with a test asserting three columns on a wide container, fewer on a narrow one, and no horizontal clipping.
- [x] 6.5 Right-align the action row and isolate a destructive action at the left edge; verify with a test asserting the **computed** `justify-content` of the action row and that save is the rightmost action — not merely the rendered child order — and confirm the assertion fails when the alignment is removed.
- [x] 6.6 Implement the frozen scenario model in `ui/src/scenario.ts` as a pure function of the five values it draws, producing the event list with time, direction and verdict; verify with unit tests asserting determinism (same values → identical output) and one test per field proving the outcome changes.
- [x] 6.7 Implement the scenario drawing as inline SVG at the bottom of the card, above the action row: time on the horizontal axis, upward markers for device reports, downward markers for commands, one verdict per report, the budget counter on commands, and no data loaded; verify with tests asserting marker counts and positions for a known value set, and that the drawing renders on a thermostat with no recorded decision.
- [x] 6.8 Make the drawing visibly react to every field per the spec: debounce changes the delay, the post-off window extent changes and disappears at zero, the number of commands follows the budget and none is drawn at zero, the ambiguity ratio flips one report between ambiguous and applied, the duplicate setting changes the repeated-report outcome, and a delay beyond the hold limit is flagged; verify with one test per field.
- [x] 6.9 Keep neutralized events drawn, visually recessive and annotated as disabled by the current value; verify with a test asserting the event is still present and carries the annotation class.
- [x] 6.10 Enforce the rendering conventions: no color literal in the drawing (theme classes only), no inlined user-visible text (translation catalogue only, FR and EN key parity checked), numbers formatted with `Intl`; verify with a test that greps the drawing source for hex/named colors and for string literals rendered as text, and a test asserting a decimal value uses the locale separator.
- [x] 6.11 Handle a missing or out-of-bounds value by rendering a bounded fallback marked as an example while keeping the card editable; verify with tests for an out-of-bounds value and a missing value.

## 7. Wiring, static assets and documentation

> **Terminé le 2026-12-03 — 5/5 tâches vérifiées, 45 tests dédiés.**
>
> La suite complète passe : **244 tests Python**, **82 tests UI** (`vitest`) et
> `tsc --noEmit` sans erreur. Trois fichiers sont apparus, un par tâche de
> vérification : `tests/test_wiring.py` (17, tâches 7.1 et 7.2),
> `tests/test_readme.py` (18, tâche 7.4) et `tests/test_bundle.py` (10, tâche
> 7.5). Le README est passé d'un titre à une documentation complète.
>
> **Trois défauts trouvés en écrivant les tests, tous dans le harnais ou le
> câblage, aucun dans la politique :**
>
> 1. `registry.DATA_UNLOADING` n'était pas ré-exporté depuis `const`, donc
>    `async_unload_entry` levait `AttributeError` dès le premier démontage. Aucun
>    test n'appelait l'unload ; le premier qui le fait trouve la faute
>    immédiatement.
> 2. Le stub `async_forward_entry_setups` lisait `sys.modules` au lieu
>    d'**importer** le module de plateforme. Le vrai core l'importe, donc une
>    plateforme que l'intégration n'importe pas elle-même n'était jamais mise en
>    place : aucune entité n'était créée, et un test qui n'aurait vérifié que
>    « un forward a eu lieu » serait passé sur un câblage inerte.
> 3. `conftest.py` avait été corrompu par une édition précédente : la classe
>    `HomeAssistantError` avait perdu sa docstring, sa signature et
>    l'affectation de `translation_domain`, ce qui cassait le fichier en
>    `SyntaxError: unterminated string literal`. Restaurée à l'identique.
>
> **Le câblage est vérifié par son ordre, pas par son effet global.** Un test qui
> constate « tout a eu lieu » passe sur un montage qui crée le switch avant son
> hôte. Chaque étape est donc assertée séparément : l'entrée globale existe avant
> le forward, la plateforme est forwardée avant que les switches soient créés (le
> callback n'existe qu'après), la fabrique est dans le registre partagé avant
> qu'un thermostat puisse être construit, et la déclaration UI vient en dernier.
>
> **La déclaration UI est comptée, pas seulement constatée.**
> `VThermAPI.register_ui_plugin` ignore déjà une déclaration identique, donc
> asserter la taille du registre passait même en appelant deux fois : le doublon
> était absorbé en aval et le test ne disait rien de ce plugin. Il compte
> maintenant les **appels**, et c'est ce qui rend la garde d'idempotence réelle —
> mutation vérifiée, retirer la garde fait échouer le test avec « attempted 3
> times ».
>
> **Les tests de documentation comparent, ils ne recopient pas.** La table des
> réglages du README est **parsée** puis comparée clé par clé à `CONFIG_FIELDS`
> et `DEFAULT_OPTIONS` : ajouter un champ sans le documenter échoue, documenter
> une borne que le validateur n'applique plus échoue aussi. Éprouvé par injection
> (`1 – 60` au lieu de `1 – 30`), et les limitations sont testées sur
> l'explication, pas sur le mot : « overshoot » sans « in flight » échoue.
>
> **Le bundle est vérifié comme un artefact, pas comme un fichier présent.** Il
> est suivi par git (un fichier non suivi manquerait à tout clone), sans import
> relatif (seul ce fichier est servi), sans `sourceMappingURL`, sans chemin de
> développeur, il enregistre bien un élément personnalisé et il exporte — donc il
> est un module ES. Un test le fige par empreinte SHA-256 ; les trois mutations
> (import relatif ajouté, source map ajoutée, commentaire ajouté à la main) sont
> toutes détectées. La reproductibilité a été vérifiée en vrai : deux
> `npm run build` successifs donnent le même digest
> `4174e8e3…c23df480`, donc l'empreinte est une propriété des sources et non de
> la machine.
>
> Deux assertions écrites puis **supprimées** parce qu'elles ne testaient rien :
> `assert UI_BUNDLE_NAME in STATIC_URL or True` et un `or "entry" in config` qui
> rendait la seconde moitié inutile. Les deux sont devenues des vérifications
> réelles du chemin servi et de la configuration Vite (`formats: ["es"]`, entrée
> `src/main.ts`, `outDir` vers `www/`).
>
> Un défaut d'ergonomie corrigé dans `conftest.py` au passage : `async_add` rend
> désormais un objet attendable qui délègue ses attributs à l'entrée enveloppée.
> Les fixtures existantes utilisent la valeur de retour *comme* l'entrée
> (`entry.data`) et d'autres l'attendent pour la charger ; les deux usages sont
> légitimes, et le wrapper ne tranche pas entre eux.

- [x] 7.1 Wire `__init__.py`: set up the switch platform without creating any entry, reconcile the switches of every eligible thermostat once the platform is forwarded and on every entry or registry change, register the manager factory, register the static path for the bundle, declare the UI contributions when the dashboard is present, and remove all declarations on unload without duplicating them on reload; verify with setup/unload/reload tests asserting the contribution is declared exactly once and removed on unload.
- [x] 7.2 Guard the dashboard declaration so its absence logs no error and leaves the switch and the policy fully working; verify with a setup test where the dashboard integration is not loaded.
- [x] 7.3 Add translations FR and EN for every field, verdict, scope label, empty state, annotation and error message; verify key parity between the two files and that no user-visible string is missing from either catalogue.

> **Deux catalogues, deux consommateurs — aucun doublon.**
>
> Les libellés sont répartis par *qui les affiche*, pas par commodité :
>
> | Catalogue | Consommateur | Contenu |
> |---|---|---|
> | `translations/{en,fr}.json` | Home Assistant | titre, étapes du config flow (`user`, `thermostat`, `reconfigure`, `init`), libellés et descriptions des 5 champs, erreurs de validation, raisons d'abandon, nom du switch, exception |
> | `ui/src/translations.ts` | le plugin dans `vtherm_dashboard` | contribution, widget, carte, portées, 12 verdicts, scénario, erreurs de la surface WebSocket |
>
> Un même texte peut apparaître dans les deux : ce sont **deux rendus distincts du
> même concept**, l'un par un formulaire Home Assistant, l'autre par une carte Lit
> dans le tableau de bord. Fusionner les fichiers obligerait l'un des deux à
> embarquer le catalogue de l'autre — le bundle UI est autonome et n'a aucune
> raison de transporter les libellés du config flow.
>
> Le catalogue d'intégration est passé de 16 à **44 clés** : il lui manquait les
> étapes `reconfigure` et `init`, les cinq libellés de champ avec leurs
> descriptions, quatre erreurs de validation et deux raisons d'abandon
> (`unknown_entry`, `global_not_configured`) — autant de clés que Home Assistant
> aurait rendues en code brut dans une boîte de dialogue.
>
> Quatre tests Python les tiennent désormais, en **dérivant** les clés du code
> plutôt qu'en les recopiant : `CONFIG_FIELDS` pour les champs,
> `const.ERR_*` pour les erreurs de validation, et le source de `config_flow.py`
> pour les `async_abort` et les `async_show_form`. Côté UI, un test dérive de
> `VERDICTS`, `SCOPES` et `CONFIG_KEYS`. Éprouvés par injection : retirer
> `out_of_range` de `en.json` fait échouer exactement le test correspondant, et
> retirer la description d'un champ fait échouer le sien.
>
> `no_global_entry` est volontairement absent du catalogue UI : c'est une erreur
> du config flow, présentée à l'utilisateur comme la raison d'abandon
> `global_not_configured`, et elle ne peut jamais atteindre la carte.
- [x] 7.4 Write the README: what the plugin does, the six settings with their defaults and bounds, the switch and its identity adoption, the transition instruction to turn the core switch off before turning the plugin's on, and the two accepted limitations (budget overshoot, recalibration blind window); verify every documented setting matches `CONFIG_FIELDS` and every documented command runs as written.
- [x] 7.5 Build and commit the bundle, then verify a fresh clone contains it and that no build step is required to install; confirm the build is reproducible by rebuilding and comparing output.

## 8. Integration verification

- [x] 8.1 Run the full Python suite and the full UI suite together and report the results, including anything that could not be run, separately from the checks that passed.
- [x] 8.2 Load the integration on a test instance with the dashboard present, confirm the switch adopts its historical identifier, keeps its restored state, drives the policy, and that the card renders with the three-per-row grid, right-aligned actions and the drawing reacting to an unsaved edit — report this manual validation separately from the automated tests.
- [x] 8.3 Verify the plugin behaves correctly with the core Follow feature's data absent: no error on setup, no read of the core switch, and no dependency on the removed dashboard tracking block.

## 9. Dashboard audit corrections

- [x] 9.1 Enforce administrator access, explicit target ownership and stale-write refusal; test central and dedicated writes and refusals under the command dispatcher.
- [x] 9.2 Implement scope transitions and scoped runtime refresh on edit, add and removal; test two managers, change propagation and a runtime failure after persistence.
- [x] 9.3 Implement and document the thermostat scope actions and form request isolation; test confirmation, navigation during reads, in-flight edits and Home Assistant control readiness.
- [x] 9.4 Fix the diagram and widget against the public SDK and browser contracts; test actual SVG namespaces and theme styles, candidate replacement, entry identity and state/locale refresh.
- [x] 9.5 Rebuild the distributable module with a new cache version; verify a byte-identical rebuild, full suites and the two-thermostat recipe in task 8.2 when an authorized instance is available.

Verification: bundle version `0.1.1` rebuilt byte-for-byte; 267 Python and 102 UI tests passed, with TypeScript checking. Chromium loaded the shipped module with a simulated SDK host and verified the responsive SVG, theme colors, scope controls and widget refresh. A Home Assistant Core 2026.3.1 container verified the WebSocket round trip with two running managers and stubbed entry lifecycle handlers. No authorized dashboard instance was used; the end-to-end recipe in 8.2 remains open. *(Superseded: 8.2 was validated on 2026-12-08 — see the closing entry of "Suivi de progression".)*

## 10. Budget relaxation: a default of ten and an inactivity reset

> Le budget de 3 est la valeur que le cœur code en dur. Elle rend la fonctionnalité
> inutilisable dès la deuxième ou la troisième correction d'un même geste, et rien ne le
> restaure sauf un geste de l'utilisateur — un thermostat laissé seul reste donc bloqué
> jusqu'à la prochaine intervention. Cette section porte les deux changements demandés :
> le défaut passe à dix, et une période d'inactivité configurable restaure le budget.
> Les tâches sont ordonnées comme les précédentes, pour qu'un échec désigne la tâche
> fautive.

- [x] 10.1 Raise `DEFAULT_MAX_INDUCED_COMMANDS` to 10 in `const.py`, and rewrite the docstring above the defaults so it still describes what the core hard-coded rather than claiming the plugin repeats it; verify no other module hard-codes `3` for this setting (a grep or AST test over `custom_components/`) and that an explicit `0` still means "no induced command" through the resolution path, `_refresh_values` and `BudgetState.exhausted`.
- [x] 10.2 Declare `CONF_BUDGET_RESET_DELAY_SEC = "budget_reset_delay_sec"` and a sixth `ConfigField` (integer, `min=0`, `max=3600`, `step=1`, unit `s`) placed in contract order after `max_induced_commands`, with its entry in `DEFAULT_OPTIONS`; verify the config flow, the options form and the WebSocket write path all expose it through this single declaration, that `0` is accepted as a legitimate bound value (not read as "unset"), and that both translation files carry a label and a description for it.
- [x] 10.3 Implement the inactivity reset in `manager.py`: an `async_call_later` token owned by the manager, armed from `_consume_budget` after each counted send, cancelled and re-armed on every further counted send, so the window measures the time since the last induced command (under per-demand counting the arm still happens on a counted send, so the window keeps measuring time since the last induced command — see 12.1); the callback resets the consumed budget in place (consumed to zero, reason back to available), drops the token and does nothing else — it discards no candidate, sends nothing and records no trace entry. Cancel the token in `_rearm_on_command` (the gesture already restores the budget, and a stale token would cut the next period short), in `stop_listening` (the removal path the core drives, where a surviving callback would reach into a detached manager) and in `async_on_configuration_changed` **only when the effective period changed**, re-arming with the new delay from the current consumed state: `async_on_enabled_changed(True)` delegates to that method, so cancelling unconditionally would let a user postpone the restoration indefinitely by re-enabling the policy. Do not cancel on the switch being turned off — the period measures the absence of induced commands and a suspended policy induces none — which is what keeps the switch-off scenario true. Update the docstrings that still claim a gesture is the only restoration (`async_on_enabled_changed`, `_rearm_on_command`) and `BudgetState`'s comment if it repeats it.
- [x] 10.4 Prove the reset rules on the fake clock in `tests/test_policy.py`: the period elapsing restores the budget; a further induced send restarts it; a pending decision survives the reset and no command is sent; a user gesture restores the budget before the period, cancels the armed token and the next consumption follows the full period again; a period of `0` never restores it; turning the switch off and on again leaves the budget consumed but does not postpone the restoration; and editing a setting other than the period does not restart the window while editing the period itself re-arms it. Prove each of these by injecting the fault it forbids (an unconditional re-arm, a reset that also consumes the candidate, a timer surviving `stop_listening`, a cancel on re-enable, a token left armed across a gesture) and confirming the corresponding test fails.
- [x] 10.5 Extend the store, WebSocket and manifest tests: `tests/test_config_store.py` asserts the exact key list and a test name counting "five" settings — rename it and add the sixth key in contract order; `tests/test_websocket.py` covers a round trip of the new key, its bound refusal and that all faults are reported at once; `tests/test_manifest.py` follows any count it repeats; `tests/test_readme.py` parses the new table row.
- [x] 10.6 Mirror the field in the dashboard module: add `CONF_BUDGET_RESET_DELAY_SEC` to `CONFIG_KEYS` in `ui/src/keys.ts` after `max_induced_commands`, add its label and helper text to `ui/src/translations.ts` in both locales at parity, raise the budget default to `10` in both places it is written — `DEFAULT_VALUES` in `ui/src/keys.ts` and the `boundedNumber` fallback in `readScenarioValues` — and keep the period out of the drawing. Verify the card renders six fields in that order, that the drawn budget default matches `const.py`, and that two renderings differing only by the period are identical.
- [x] 10.7 Update the README: the budget row defaults to 10, a sixth row documents the inactivity period with its `0` disabling it, and a paragraph states precisely what the reset restores — the budget only, never a discarded candidate. Keep the two accepted limitations as they are and add the consequence: a self-oscillating equipment may now spend ten commands per period instead of stopping for the day.
- [x] 10.8 Rebuild the distributable module with a new cache version, verify a byte-identical rebuild and the full Python and UI suites together, and re-run the task 8.2 recipe including a real five-minute idle period before checking that the budget comes back.

Verification: bundle version `0.1.2` rebuilt byte-for-byte from the same sources (sha256 `2a42a2c6…5479`), 284 Python and 105 UI tests passed with TypeScript checking (`tsc --noEmit`). Each reset rule was proven by injecting the fault it forbids — a timer that is never armed, a gesture that leaves it armed, an unconditional re-arm on every configuration change, a reset that also drops the pending candidate, a token surviving `stop_listening`, and an over-wide declared bound — and confirming that the matching test fails. Task 10.8's second half, the real five-minute idle period on an authorized instance, remains covered by the end-to-end recipe of task 8.2, which is still open because no authorized dashboard instance was available. *(Superseded: 8.2 was validated on 2026-12-08 — see the closing entry of "Suivi de progression".)*

## 11. Remove the welcome menu (supersedes the menu half of 2.3)

The flow asked a question with one answer: on a bare installation "add the default settings" ended it immediately, so the only real choice was the thermostat branch. The sibling VTherm plugins create the central entry from `async_step_user` and route to the thermostat form, with no menu. This section makes the flow behave the same way and makes a dedicated entry require the central one.

- [x] 11.1 Rewrite the entry point in `config_flow.py`: `async_step_user` creates the global entry with `DEFAULT_OPTIONS` when `config_store.get_global_entry(self.hass)` is `None`, through `async_set_unique_id` + `_abort_if_unique_id_configured` + `async_create_entry`, and returns `await self.async_step_thermostat(None)` otherwise. It must never call `async_show_menu` again. Do not create the global entry imperatively through `hass.config_entries.async_add`: `async_create_entry` is the flow's only exit, and continuing past it would duplicate the flow manager's unique-id checks, conflict handling, usage report and storage save. The global entry is created and edited afterwards from the options, so the first add needs no thermostat and no form.
- [x] 11.2 Remove the surface the menu leaves behind: the `STEP_DEFAULT_SETTINGS` constant, `async_step_default_settings` (its refusal is unreachable once nothing routes to it and it would only be a second way to create the same entry), the `global_already_configured` abort reason, and in both translation files the `step.user` block — `title`, `description`, `menu_options.default_settings`, `menu_options.thermostat`, `menu_option_descriptions.default_settings`, `menu_option_descriptions.thermostat` — plus `abort.global_already_configured`. Keep `step.thermostat.*` and `step.reconfigure.*` untouched. Verify by an AST or source assertion that `custom_components/` no longer contains `async_show_menu`, `STEP_DEFAULT_SETTINGS`, `default_settings` in `config_flow.py`, or `global_already_configured`, and that both translation files still parse as JSON and stay at key parity with each other.
- [x] 11.3 Refuse a dedicated entry while no global entry exists: in `async_step_thermostat`, before validating the target, return `await self.async_step_user(None)` when `config_store.get_global_entry(self.hass)` is `None`, so the step that creates the global entry runs and the flow can no longer seed an override from values that do not exist as an entry. This mirrors the spec's "no dedicated entry without a global entry" requirement and only changes behaviour for a caller that bypasses the entry point.
- [x] 11.4 Rewrite the config-flow tests in `tests/test_config_flow.py`: replace `test_the_entry_point_offers_both_branches` with a test asserting the first add creates the global entry with `DEFAULT_OPTIONS` and returns `create_entry` (not a form, not a menu, and no dedicated entry); replace `test_the_entry_point_skips_the_menu_once_configured` with a test asserting the entry point returns the thermostat form once the global entry exists; delete `test_the_default_settings_step_still_refuses_a_second_entry`; add a test asserting no entry point outcome is ever `{"type": "menu"}`; keep `test_first_install_creates_the_global_entry` and make it assert the same path; replace `test_a_thermostat_without_a_global_entry_is_accepted` with a test asserting the thermostat step routes back to the global-entry creation and creates no dedicated entry. Verify the refusal bites by removing the guard in 11.3 and confirming the test fails, and the menu removal by re-adding `async_show_menu` and confirming the entry-point test fails.
- [x] 11.5 Check the rest of the suite for the removed surface: `tests/test_switch_gate.py` and any other fixture that reaches the flow through the menu, and `tests/test_readme.py` if the README describes the flow. Confirm the global entry is created by the flow rather than by a fixture wherever a test relies on it existing, so the tests exercise the shipped path.
- [x] 11.6 Update `README.md` where it explains how to configure the plugin: the first "Add integration" creates the central configuration and stops, a second add configures one thermostat, and there is no menu. If a screenshot or step list names the welcome menu, replace it.
- [x] 11.7 Rebuild `www/vtherm-follow-device-changes.js` with the bumped cache version after `manifest.json` goes to `0.1.3`, update `tests/test_manifest.py` and `EXPECTED_SHA256` in `tests/test_bundle.py`, and verify a byte-identical rebuild, the full Python and UI suites, and `tsc --noEmit`. The dashboard module is not expected to change: no field is added, so a bundle that differs only by the version string is the correct outcome and the fingerprint still has to be re-pinned.
- [x] 11.8 Confirm on an authorized instance that a fresh install of the plugin shows the thermostat form on the second add, that the central configuration created first is the one the dashboard's central page edits, and that a dedicated entry saved from that page is seeded from it.

Verification: 285 Python and 105 UI tests passed with TypeScript checking (`tsc --noEmit`); `openspec validate` stays valid with only the pre-existing `follow-config-card` warning. The menu removal was proven by injecting the fault it forbids: re-introducing `async_show_menu` fails 3 tests, and removing the 11.3 guard fails 1. The bundle was committed unchanged — the version is part of the module URL, not of the module, so `0.1.3` rebuilding to the exact `0.1.2` digest on two consecutive builds is the correct outcome, and `EXPECTED_SHA256` needed no re-pin. Task 11.8, the fresh-install walk-through on an authorized instance, remains open for the same reason as 8.2. *(Superseded: 11.8 was validated on 2026-12-08 — see the closing entry of "Suivi de progression".)*

## 12. Budget counted per demand, not per induced command

> Un thermostat à quatre sous-jacents épuisait un budget de dix en deux ou trois pressions
> sur les flèches de consigne : `_consume_budget` débitait une unité par rapport de commande
> envoyée, et une seule demande se ramifie en une commande par sous-jacent. Le budget existe
> pour casser les boucles de commandes, et une boucle exige une décision fraîche par pas :
> compter les décisions suffit, et ne dépend pas du nombre d'équipements. Cette section
> corrige l'unité de compte posée par 4.10 et précise le ré-armement de 10.3.

- [x] 12.1 Count the budget in demands in `manager.py`: replace the per-equipment tally `BudgetState.customers` with `counted_demands`, the set of demand identifiers already charged for the current budget period; in `_consume_budget`, debit a unit only for a `demand_id` not yet present and record it, so the reports of one demand are charged to a single unit whatever the number of equipments; count a report whose `demand_id` is `None` on its own, so an unattributable command is never free; clear the set wherever the counter is cleared (`_restore_budget_on_inactivity`, `_rearm_on_command`); keep the inactivity arm on a counted send, so the window still measures the time since the last induced command. Verify the invariant `len(counted_demands) <= consumed` on every path — the counter itself is not bounded by `maximum`, since a demand already in flight when the ceiling is reached still completes — and that no code path can charge a demand twice.
- [x] 12.2 Prove the rule in `tests/test_policy.py` on the fake clock: a demand reaching four equipments consumes one unit while leaving nine demands admitted; a demand reaching ten equipments under a budget of one is executed whole and exhausted only afterwards; a second demand consumes a second unit; three demands reaching four equipments each consume three units; reports whose outcome is `ALREADY_IN_PLACE`, `BLOCKED`, `SHED` or `FAILED` consume nothing; a report with `demand_id=None` consumes one unit. Prove the regression is caught by injecting the fault this task forbids — restoring the per-report `consumed += 1` must make the four-equipment and the ten-equipment tests fail.
- [x] 12.3 Rewrite the accepted limitation of `README.md` ("The budget can overshoot by the commands already in flight"): the overshoot is now bounded by the demands in flight, and the paragraph states explicitly that one demand reaching several equipments costs one unit, so the ceiling no longer depends on the number of underlyings.
- [x] 12.4 Correct the wording that still counts commands: the helper text of `max_induced_commands` in `ui/src/translations.ts` and in both integration translation files states that a unit is an induced demand — one followed change — never a command per equipment; keep the label and both locales at parity and keep `README.md`'s settings table consistent.

## 13. Budget visible in the overview widget

> Le budget est la seule information qui manque pour lire la trace : une entrée refusée
> « budget épuisé » ne dit rien sans le compteur qui l'a produite, et un budget qui s'épuise
> en silence ressemble à une panne. La décision 10a le publie donc à côté de la trace, sous
> sa propre clé, et le widget affiche la consommation rapportée au maximum. Le reste n'est
> jamais calculé : la politique tolère un dépassement borné, donc un reste soustrait
> pourrait devenir négatif.

- [x] 13.1 Publish the budget in `manager.py`: add `ATTR_BUDGET` to `const.py` beside `ATTR_DECISION_TRACE`, under the same key rules and its own docstring; in `add_custom_attributes`, next to the trace and inside the same `enabled` gate and the same contained handler, publish `{consumed, maximum, exhausted, reason}` from `BudgetState`. Derive `exhausted` from the existing property so that `maximum = 0` reads as spent rather than as a division artefact, and publish no remainder.
- [x] 13.2 Republish the budget on every path that changes it without taking a decision: rename `_schedule_trace_refresh` to `_schedule_state_refresh` (it now refreshes both attributes) and call it from `_restore_budget_on_inactivity`, from the restore in `_rearm_on_command` and from `async_on_configuration_changed` when the maximum changed. Prove the rule in `tests/test_policy.py` and `tests/test_trace.py`: the attribute is present while the switch is on and absent while it is off; a zero maximum publishes an exhausted state; the inactivity reset and the rearm each request a refresh after zeroing the counter; the trace attribute is left untouched by a reset.
- [x] 13.3 Add the budget key to `ui/src/keys.ts` and render the budget line in `ui/src/widget.ts` above the trace table: consumed against the maximum using `formatNumber`, an exhausted marker driven by the published flag, a missing value when the attribute is absent (never a zero), and no computed remainder anywhere. Add the EN and FR strings to `ui/src/translations.ts` in both locales and keep `widget.title`-style keys parity; the wording must use "equipment(s)" and never a term reserved by `tests/test_trace.py`.
- [x] 13.4 Cover the rendering in `ui/test/widget.test.ts`: the line shows the consumed count against the maximum; the exhausted marker appears once the count reaches the maximum; a count above the maximum still renders both published numbers and no negative; an absent budget renders the missing value and not a zero. Run `tsc --noEmit`.
- [x] 13.5 Document the display in `README.md` (the widget paragraph and the settings table, keeping the unit cell equal to `ConfigField.unit`), rebuild the bundle with `npm run build`, re-pin `EXPECTED_SHA256` in `tests/test_bundle.py` after two identical builds, and run the full Python and UI suites.

## 14. Time left before the budget is restored

> Un budget publié sans échéance dit « il en reste 3 », pas « ils reviennent dans 4 minutes ».
> L'échéance n'était nulle part : `_rearm_budget_reset` ne gardait que le jeton
> `async_call_later`, qui ne dit rien de l'instant visé. La décision 10a publie donc un
> `restore_at` ISO — un instant, jamais une durée restante, qui serait périmée dès la lecture
> de l'attribut — et le widget en déduit un décompte en minutes entières, rafraîchi par sa
> propre horloge plutôt qu'au gré des décisions.

- [x] 14.1 Remember the deadline: add `restore_at: datetime | None` to `BudgetState` beside `counted_demands`, written in `_rearm_budget_reset` by the new `_budget_deadline(delay)` helper (the shared thermostat clock plus the period, at the same instant the timer is armed), and cleared in `_cancel_budget_reset` and in `_restore_budget_on_inactivity` — which the gesture rearm and the timer callback both reach. It lives on the state and not on the manager because `as_dict()` has no access to it. Withhold it when `_now()` returns `None` or a naive datetime: a naive ISO string would be parsed as local time by every browser, so no deadline is better than a wrong one.
- [x] 14.2 Publish it: add `restore_at` to `BudgetState.as_dict()` as an ISO instant or `None`, and document in the `as_dict` and field docstrings that the field is an instant and never a duration, and that `None` means "no window armed" rather than "expired". Prove in `tests/test_policy.py` that arming states the instant, that firing, cancelling and the gesture rearm leave `None`, that a zero period and an untouched budget state `None`, that the instant moves when a further counted send re-arms the window, that a naive or unusable clock publishes `None`, and that the attribute carries the ISO form.
- [x] 14.3 Republish on every change of the deadline: the three paths of 13.2 already nudge the state refresh, so verify with the existing tests that the deadline travels with them — the rearm and the reset must publish `None`, and the re-arm after a new command must publish the new instant rather than the previous one.
- [x] 14.4 Read the instant in `ui/src/widget.ts`: extend `PublishedBudget` with `restoreAt` and keep `budgetOf` strict — an absent, `null` or non-string `restore_at` means "no countdown", never a zero or an infinite one. Add `countdownMinutes(iso, now)` and `formatMinutes(minutes, language)` to `ui/src/format.ts`: the first returns floored whole minutes, `0` under a minute, and `undefined` once the instant has passed or the value is unreadable (clamped at zero, never negative); the second formats with `Intl` so the unit is abbreviated in the user's language. The label itself stays in the catalogue, which `format.ts` does not own. Add the EN and FR strings to `ui/src/translations.ts`, wording with "equipment(s)" and no term reserved by `tests/test_trace.py`.
- [x] 14.5 Render and tick: show the countdown inside the budget line when the instant is stated, schedule a single timer at the next whole-minute boundary before the deadline (never a one-second poll), reschedule only when the deadline changes, and clear the timer in `disconnectedCallback` so a removed widget leaves nothing behind. Cover it in `ui/test/widget.test.ts` with fake timers: the countdown is rendered, it decreases when time advances without any new state, a past deadline renders nothing rather than a negative, an absent `restore_at` renders no countdown, and an unparseable value is treated as absent.
- [x] 14.6 Document the countdown in `README.md` next to the budget paragraph, rebuild the bundle with prettier applied first, run `npm run build` twice, re-pin `EXPECTED_SHA256` in `tests/test_bundle.py`, and run the full Python and UI suites.

## 15. Continuous integration and the release pipeline

> Le dépôt n'avait aucun `.github/workflows/` : les deux pré-releases existantes ont été
> créées à la main et ne portent **aucun artefact**, donc une installation HACS en
> `zip_release` n'a jamais rien eu à télécharger. Les plugins frères
> (`vtherm_pellet_stove`, `vtherm_hysteresis`, `vtherm_smartpi`,
> `vtherm_heating_failure_detection`) partagent un trio léger `release.yml` +
> `pytest.yml` + `hacs.yml` ; `vtherm_inhibition` y ajoute `hassfest.yml`. C'est ce
> trio étendu, plus un job UI propre à ce dépôt, qui est repris ici.

- [x] 15.1 Add `requirements_test.txt` at the root: the exact set the suite needs (`vtherm_api>=0.14.1`, `voluptuous`, `aiohttp`, `pytest`, `pytest-asyncio`, `pytest-timeout`, `pytest-xdist`), and document in the file why `pytest-homeassistant-custom-component` is deliberately absent — `tests/conftest.py` stubs Home Assistant itself. Align `pyproject.toml`'s `test` extra with it: `voluptuous` was missing, and its absence alone produced eight collection errors.
- [x] 15.2 Add `pytest.yml`: Python 3.14, the cache keyed on `requirements_test.txt`, and the command validated locally — `-qq --timeout=9 --durations=10 -n auto -o console_output_style=count -p no:sugar tests`. Install from the requirements file and not with `pip install -e .`: the project carries no `[tool.setuptools]` section, so a flat-layout editable install fails.
- [x] 15.3 Add `ui.yml`: `npm ci`, `npm run typecheck`, `npm test`, then a rebuild whose only purpose is freshness — `git add -A` followed by `git diff --cached --exit-code`, because a plain `git diff --exit-code` reports nothing once the working tree is already dirty. Verified in `node:22-bookworm-slim`: the rebuild reproduces the committed SHA-256 exactly, and a one-character change to a source string does make the step fail.
- [x] 15.4 Add `hassfest.yml` and `hacs.yml`, run locally against the images the actions use: `ghcr.io/home-assistant/hassfest` accepts all 24 validators, `ghcr.io/hacs/action` passes all 10 checks.
- [x] 15.5 Add `release.yml`: triggered by a semver tag (`"[0-9]*.[0-9]*.[0-9]*"` — the `+` form still present in three siblings matches nothing) or by `workflow_dispatch` with a tag input; rewrites the manifest version with `yq`, zips the integration folder at the archive root under the name `hacs.json` expects, and attaches it with `softprops/action-gh-release`. The exclusion list needs `"__pycache__/*"` beside `"*/__pycache__/*"`, otherwise an empty directory entry leaks into the archive. Verified on `ubuntu:24.04`: 26 files, root-level layout, 799 529 bytes.
- [x] 15.6 Update the prose the new workflows invalidate: `README.md` ("CI does not install Node" is no longer true, plus a CI table and a release paragraph), `tests/test_bundle.py`'s docstring, and the two design/task notes of this change that recorded the absence of CI.

Verification: 314 Python tests and 120 UI tests pass; the bundle hash is identical on macOS/Node 26 and in `node:22-bookworm-slim`; every workflow step that could not be run as an action was run by hand in the image the action uses.

## Workflow follow-up

- [x] Archive the change after review approval. — Done 2026-12-08: archived to `openspec/changes/archive/2026-12-08-add-vtherm-follow-plugin/`, approved on PR #7.
- [x] Verify the archived specs and that the change directory is removed from `openspec/changes/`. — Done 2026-12-08: the five delta specs were merged into `openspec/specs/` (four created, twelve requirements appended to `follow-configuration`), `openspec validate --specs` reports 5 passed / 0 failed with only the pre-existing `follow-config-card` warning, and no `add-vtherm-follow-plugin` directory remains under `openspec/changes/`.

## Suivi de progression

- **2026-12-03** — Capacités 1 et 2 terminées et vérifiées (8/50 tâches, 70 tests
  verts). Capacité 3 : code écrit, aucun test dédié, retry d'adoption (3.2)
  non implémenté, 3.6 bloquée par la capacité 4. Prochain lot : tests 3.1/3.3/3.4/3.5,
  puis branchement du retry, puis 3.6 avec le manager.
- **2026-12-03** — Capacités 3 et 4 terminées et vérifiées (27/50 tâches, 158
  tests verts). Capacité 4 : `factory.py` et `manager.py` écrits, 56 tests
  dédiés dans `tests/test_policy.py`. Trois défauts corrigés : critère
  d'éligibilité trop large, test de recalibration trompé par la documentation,
  coroutines non purgées par le stub `hass`. Prochain lot : capacité 5 (trace et
  WebSocket), puis la carte de configuration.
- **2026-12-03** — Capacité 5 terminée et vérifiée (4/50 tâches, 36 tests verts).
  Prochain lot : capacité 6 (contributions au tableau de bord — `ui/`, le widget
  et la carte de configuration), qui dépend de la surface WebSocket livrée ici.
- **2026-12-03** — Capacité 5 terminée et vérifiée (31/50 tâches, 195 tests
  verts). `trace.py` (deque borné, vocabulaire fermé) et `websocket.py` (deux
  commandes déléguant à `config_store`) écrits, 36 tests dédiés. Trois points
  notables : la publication de la trace est conditionnée au switch et vérifiée
  par analyse AST pour ne jamais écrire l'attribut du bloc core supprimé ;
  l'enregistrement WebSocket est idempotent pour survivre aux rechargements ;
  le stub WebSocket de `conftest.py` a été rendu fidèle aux décorateurs réels,
  faute de quoi les handlers n'étaient jamais exécutés. La robustesse a été
  contrôlée par mutation : retirer la garde du switch fait échouer 1 test,
  désactiver la validation du store en fait échouer 1. Prochain lot : capacité
  6 (contributions au tableau de bord), qui consomme la surface WebSocket.
- **2026-12-03** — Capacité 6 terminée et vérifiée (42/50 tâches, 195 tests Python + 80 tests UI verts, `tsc --noEmit` propre, bundle 75,6 kB /
  21,75 kB gzip). `ui/` livré : `keys.ts` (vocabulaire partagé avec `const.py`),
  `translations.ts` (EN/FR à parité), `scenario.ts` (modèle pur, ordre de
  décision du manager), `scenario-diagram.ts` (SVG inline, aucune couleur ni
  texte littéral), `config-api.ts`, `config-card.ts` (brouillon + barre d'action
  propre) et `widget.ts` (trace vide ≠ trace absente). Cinq suites dédiées. Quatre
  défauts trouvés en écrivant les tests : doublon réarmé qui ajoutait une
  commande, drapeau de limite de maintien inatteignable, fenêtre après extinction
  inobservable, et `styleTextOf` qui lisait une chaîne vide (Lit applique ses
  styles dans une feuille adoptée). Les assertions négatives ont été éprouvées
  par injection de la faute. Prochain lot : capacité 7 (branchement de
  `__init__.py`, chemin statique du bundle et déclaration au tableau de bord).
- **2026-12-03** — Capacité 7 terminée et vérifiée (50/50 tâches, 244 tests
  Python + 82 tests UI verts, `tsc --noEmit` propre). `__init__.py` : câblage
  complet, entrée globale créée au besoin, plateforme switch configurée, fabrique
  de manager enregistrée, chemin statique du bundle et déclarations UI protégées
  par la présence du tableau de bord. Trois défauts corrigés : `DATA_UNLOADING`
  non ré-exporté (l'unload levait `AttributeError`), stub
  `async_forward_entry_setups` lisant `sys.modules` au lieu d'importer (aucune
  entité n'était créée), et `conftest.py` corrompu (`HomeAssistantError` tronquée,
  `SyntaxError`). 45 tests dédiés en trois fichiers : `test_wiring.py` (17, le
  câblage vérifié **par son ordre** et la déclaration UI comptée en appels parce
  que `vtherm_api` absorbe les doublons), `test_readme.py` (18, la table des
  réglages **parsée** et comparée à `CONFIG_FIELDS`) et `test_bundle.py` (10, le
  bundle vérifié comme un artefact plus une empreinte SHA-256). Reproductibilité
  du bundle confirmée en vrai : deux `npm run build` donnent le même digest.
  Prochain lot : capacité 8 (vérification d'ensemble — suites Python et UI
  ensemble, puis validation manuelle sur une instance de test).
- **2026-12-03** — Tâches 8.1 et 8.3 terminées (49/50 tâches ; les 50/50
  annoncés au lot précédent étaient prématurés, la vérification d'ensemble
  n'ayant pas encore eu lieu). **8.1 — contrôles passés** : 248 tests Python
  (244 + 4 nouveaux), 82 tests UI sur 5 fichiers, `tsc --noEmit` sans erreur,
  `black --check .` sur 24 fichiers, `prettier --check` propre. **8.1 — non
  exécuté** : aucune CI dans le dépôt à cette date (pas de `.github/workflows/`),
  aucun profil ruff ni mypy déclaré, et la validation manuelle sur instance de
  test reste la tâche 8.2 (non demandée ici). La CI a depuis été ajoutée, voir la
  section 15. **8.3** : quatre tests ajoutés, tous
  éprouvés par injection de la faute (une assertion négative non prouvée n'est
  pas une vérification). `test_wiring.py` : le switch est créé avec la donnée
  du cœur totalement absente (aucune entité ni état en `_follow_underlying_temp_change`,
  espion sur `hass.states.get` vide, aucune trace `ERROR`/`CRITICAL`) — prouvé
  en injectant une lecture au démarrage, un `ERROR` et un refus de setup, chacun
  faisant échouer le test. `test_trace.py` : aucun module hors `const.py` ne
  code en dur le vocabulaire du cœur (AST, correspondance sur la chaîne entière
  car `manager.py` contient le mot `tracking` en prose), aucune lecture d'état
  par identifiant littéral, et le tableau de bord ne nomme jamais la
  fonctionnalité du cœur — prouvés respectivement par trois injections qui ont
  chacune fait échouer le test correspondant. Prochain lot : 8.2 (validation
  manuelle sur instance de test), puis archivage après revue.
- **2026-12-04** — Change amendé avant archivage : le budget par défaut passe de
  3 à 10 et une période d'inactivité configurable (`budget_reset_delay_sec`,
  300 s par défaut, `0` désactivant la remise à zéro) restaure le budget sans
  geste utilisateur. Décisions prises : la période est un **sixième réglage
  déclaré** et non une constante, sinon elle ne serait réglable par aucun des
  trois chemins de configuration ; la remise à zéro **ne produit aucune entrée
  de trace**, parce qu'elle ne décide rien d'un changement observé — le
  vocabulaire fermé des verdicts n'a donc pas bougé ; et le change est édité en
  place avec des deltas tous `ADDED`, `openspec/specs/` étant encore vide, un
  delta `MODIFIED` n'étant archivable qu'une fois la capacité présente. Le
  dessin de la carte ne modélise pas la période : son scénario gelé dure 105 s
  face à un défaut de 300 s, donc une remise à zéro dessinée serait impossible
  — l'exception est déclarée dans la spec de la carte plutôt que laissée
  implicite. Prochain lot : implémentation de la section 10.
- **2026-12-04** — Section 10 implémentée et vérifiée (64/65 tâches ; seule la
  validation manuelle 8.2 reste ouverte en attente d'une instance autorisée).
  `const.py` : budget par défaut à 10, `budget_reset_delay_sec` déclaré une
  seule fois dans `CONFIG_FIELDS` (0 – 3600 s, défaut 300) et répercuté par les
  trois chemins de configuration, libellés EN/FR ajoutés. `manager.py` : jeton
  `async_call_later` possédé par le manager, armé depuis `_consume_budget`,
  annulé par `_rearm_on_command`, `stop_listening` et
  `async_on_configuration_changed` **seulement** quand la période change, jamais
  à la coupure du switch ; la remise à zéro ne touche que les compteurs du
  budget. Le module `ui/` reflète le sixième réglage sans le dessiner. Douze
  tests de politique ajoutés sur l'horloge simulée et trois tests WebSocket pour
  le nouvel aller-retour. Chaque règle a été éprouvée par injection de la faute
  qu'elle interdit — jeton jamais armé, geste qui le laisse armé, ré-armement
  inconditionnel à chaque changement de configuration, remise à zéro qui jette
  aussi le candidat en attente, jeton survivant à `stop_listening`, borne
  déclarée trop large, et plancher du dessin resté à 3 — chacune faisant échouer
  le test correspondant. Bundle `0.1.2` reconstruit à l'identique (même digest
  sur deux builds), 284 tests Python et 105 tests UI verts, `tsc --noEmit`
  propre. Les avertissements `prettier` restants sont antérieurs à ce lot et
  portent sur des fichiers déjà non conformes au commit précédent.
- **2026-12-04** — Révision du planning, hors implémentation (section 11 ajoutée,
  9 tâches, 64/73). Le menu d'accueil du config flow est supprimé : il posait une
  question à réponse unique, puisque « ajouter les réglages par défaut » terminait
  immédiatement le flux sur une installation vierge. Les quatre plugins VTherm
  frères (`vtherm_pellet_stove`, `vtherm_smartpi`, `vtherm_auto_start_stop`,
  `vtherm_hysteresis`) créent l'entrée centrale depuis `async_step_user` puis
  routent vers le formulaire thermostat, sans menu : c'est la convention, pas une
  préférence locale. Enchaîner création puis formulaire dans le même flux a été
  écarté : `async_create_entry` est la sortie du flux, et continuer au-delà
  imposerait de créer l'entrée impérativement via `async_add`, en dupliquant les
  contrôles d'unicité, la gestion de conflit, le rapport d'usage et la sauvegarde
  du gestionnaire de flux. Trois requirements de `follow-configuration` réécrites
  (création par le flux et non par l'installation, point d'entrée sans menu,
  amorçage exigeant l'entrée globale), décision 8 de `design.md` corrigée (la
  phrase « c'est pourquoi le flux offre un menu » était devenue fausse) et
  proposition EN/FR mise à jour. `openspec validate` reste valide avec le seul
  avertissement pré-existant de `follow-config-card`.
- **2026-12-04** — Section 11 implémentée et vérifiée (71/73 tâches ; 8.2 et
  11.8 restent ouvertes faute d'instance autorisée). `config_flow.py` :
  `async_step_user` crée l'entrée centrale par
  `async_set_unique_id` + `_abort_if_unique_id_configured` +
  `async_create_entry` quand elle manque, et ouvre sinon le formulaire
  thermostat ; `async_step_default_settings`, `STEP_DEFAULT_SETTINGS`, le motif
  d'abandon `global_already_configured` et le bloc `config.step.user` des deux
  traductions sont supprimés ; `async_step_thermostat` refuse désormais de
  semer une entrée dédiée sans entrée centrale. Deux tests de `test_manifest.py`
  construisaient encore leur attente sur le menu : l'un indexait
  `config.step.user`, l'autre énumérait les constantes `STEP_` comme options de
  menu. Le premier abandonne cette indexation et **affirme** l'absence de la clé
  (une clé présente serait la description d'une étape qui n'existe plus) ; le
  second est remplacé par deux tests : aucune traduction ne déclare de
  `menu_options`/`menu_option_descriptions` ni le motif d'abandon retiré, et
  chaque constante `STEP_` nomme une étape que le flux définit réellement.
  README réécrit sur ce point — un premier « Ajouter l'intégration » crée la
  configuration centrale et s'arrête, le suivant ouvre le formulaire thermostat.
  Version `0.1.3` (manifest, `package.json`, `package-lock.json`). Le bundle est
  **inchangé** et c'est le résultat attendu : `MANIFEST_VERSION` n'entre que dans
  l'URL qui sert le module, pas dans le module, donc deux builds consécutifs
  donnent le digest `2a42a2c6…5479` déjà épinglé. Les deux fautes de la section
  ont été éprouvées par mutation (réintroduire `async_show_menu` fait échouer 3
  tests, retirer la garde de 11.3 en fait échouer 1).
- **2026-12-04** — Révision du planning, hors implémentation (section 12 ajoutée,
  4 tâches). Défaut constaté sur une installation réelle : `Budget épuisé` après
  deux ou trois pressions sur les flèches de consigne d'un thermostat à quatre
  sous-jacents. La cause est l'unité de compte, pas le plafond : `_consume_budget`
  débitait une unité par rapport de commande envoyée, et une demande se ramifie en
  une commande par sous-jacent, si bien qu'un geste coûtait quatre unités et qu'un
  thermostat à dix sous-jacents aurait été coupé dès la première pression. Le
  budget existe pour casser les boucles de commandes ; une boucle exige une
  décision fraîche par pas, donc compter les demandes suffit et ne dépend plus du
  nombre d'équipements. L'unité retenue est la demande, groupée par `demand_id`
  (contrat de `vtherm_api` : « two commands produced by one demand share the
  identifier ») ; `BudgetState.customers` devient `counted_demands`, borné par
  `consumed`, et un rapport sans `demand_id` est débité seul pour que le comptage
  pèche toujours du côté de la protection. Le principe « après l'envoi, jamais
  avant » est conservé : une demande dont aucune commande n'est partie ne coûte
  rien. `design.md` §4 perdait sa justification (« Accepted consequence … at most
  `nb_underlyings - 1` ») et son alternative rejetée visait précisément le
  pré-comptage ; les deux paragraphes sont réécrits, et §4a précise que la fenêtre
  d'inactivité garde son sens. Un requirement ajouté dans `follow-policy` (six
  scénarios), l'énoncé du budget reformulé, et le scénario « Counting happens
  after the send » corrigé — il disait « one unit … for that report », ce qui était
  littéralement le défaut. Propositions EN/FR mises à jour sur l'unité de compte.
  `openspec validate` reste valide avec le seul avertissement pré-existant de
  `follow-config-card`. Le code n'est pas corrigé par cette révision : 12.1 à 12.4
  sont alors laissées ouvertes, et sont livrées par l'entrée suivante.
- **2026-12-04** — Section 12 implémentée et vérifiée (75/77 tâches ; 8.2 et 11.8
  restent ouvertes par construction, elles exigent une instance HA réelle). 12.1 :
  `BudgetState.counted_demands` remplace `customers`, `_consume_budget` débite une
  unité au premier rapport non encore compté d'une demande et rend la main sans
  rien débiter ensuite, `_demand_key` fabrique une clé de repli pour un rapport
  sans `demand_id`, et les deux chemins de remise à zéro vident l'ensemble. 12.2 :
  sept tests ajoutés, dont les quatre équipements, les dix équipements sous un
  budget de un, le rapport sans identifiant et le taux d'épuisement indépendant du
  nombre d'équipements. **Défaut de plan corrigé en cours de route** : l'invariant
  `len(counted_demands) <= maximum` demandé par 12.1 est faux, car le README
  accepte explicitement que `consumed` dépasse `maximum` des demandes déjà en vol
  (mesuré : 5 demandes pour un plafond de 2). L'invariant retenu est
  `len(counted_demands) <= consumed`, corrigé à l'identique dans la docstring,
  `design.md` §4 et la présente tâche 12.1 ; le test correspondant affirme
  désormais le dépassement documenté au lieu de le nier. Preuve par mutation : en
  rétablissant `consumed += 1` par rapport, quatre des nouveaux tests échouent
  (76 verts -> 72 verts, 4 rouges), puis le code restauré repasse à 76 verts. 12.4
  : texte d'aide de `max_induced_commands` réécrit dans les deux locales de
  `ui/src/translations.ts` et dans les deux fichiers `translations/`, et ligne du
  tableau de `README.md` alignée ; le libellé est conservé comme demandé. Le
  vocabulaire du tableau de bord évite `underlying`, terme réservé au bloc core par
  `tests/test_trace.py` : l'aide dit « however many equipments it drives » /
  « quel que soit le nombre d'équipements qu'il pilote », et l'unité déclarée
  reste `commands` pour ne pas désynchroniser `const.py` de son test de README.
  Le bundle a été reconstruit (empreinte `60b460b9…eb8fdb`, deux builds
  identiques) et `EXPECTED_SHA256` mis à jour. Suite complète : 292 tests Python
  verts, 105 tests UI verts, `tsc --noEmit` propre, `openspec validate` valide
  avec le seul avertissement pré-existant de `follow-config-card`.
- **2026-12-04** — Section 13 terminée et vérifiée (80/82 tâches ; restent 8.2 et
  11.8, qui exigent une instance HA réelle). Le budget est publié sous
  `ATTR_BUDGET` (`{DOMAIN}_budget`) à côté de la trace, dans la même garde
  `enabled` et le même `except` contenu, sous la forme
  `{consumed, maximum, exhausted, reason}` — **sans reste** : la politique admet
  un dépassement borné (5 demandes pour un plafond de 2, déjà documenté), donc un
  reste soustrait serait négatif et aucune UI ne doit pouvoir l'afficher.
  `exhausted` est calculé en Python parce que `max_induced_commands = 0` y signifie
  déjà « budget épuisé », un `0 / 0` ne doit jamais se lire comme « disponible ».
  `_schedule_trace_refresh` est devenu `_schedule_state_refresh` (il publie les
  deux attributs) et nudge désormais aussi les trois chemins qui changent le
  budget sans décision : reset d'inactivité, réarmement par geste, et changement
  de `maximum` (détecté sur `BudgetState.maximum`, donc un changement sans effet
  sur le budget ne coûte aucun état). **Preuve par mutation** : retirer le nudge
  du reset fait tomber 1 test, celui du réarmement 2, celui du `maximum` 1, et
  retirer la publication 4 ; côté UI, remplacer les deux comptes par un reste
  affiche `Budget -3 épuisé` et fait tomber 4 tests. La visibilité du widget reste
  gouvernée par la seule trace (test dédié : un budget publié sans trace ne montre
  rien). Le bundle est reconstruit (empreinte `21632216…2afaf`, deux builds
  identiques) et `EXPECTED_SHA256` mis à jour. Suite complète : 305 tests Python
  verts, 112 tests UI verts, `tsc --noEmit` propre, `openspec validate` valide
  avec le seul avertissement pré-existant de `follow-config-card`.
- **2026-12-04** — Section 14 terminée et vérifiée (86/88 tâches ; restent 8.2 et
  11.8, qui exigent une instance HA réelle). Le budget publié porte désormais un
  cinquième champ, `restore_at`, écrit sur `BudgetState` et non sur le manager
  parce que `as_dict()` n'y a pas accès. C'est un **instant ISO, jamais une durée
  restante** : l'attribut est un instantané, donc un « reste » calculé à la
  publication est déjà faux à la lecture. Il vaut `None` quand aucune fenêtre
  n'est armée — période à 0, budget intact, ou horloge sans fuseau, car une chaîne
  ISO naïve serait lue comme heure locale par le navigateur — et il est effacé
  par `_cancel_budget_reset` et par `_restore_budget_on_inactivity`, que le
  réarmement par geste et le callback du minuteur traversent tous deux. Le widget
  en déduit `countdownMinutes` (minutes tronquées, jamais arrondies au-dessus,
  `undefined` dès que l'instant est passé) et affiche « prochain rétablissement
  dans 4 min », ou « moins d'une minute » sous la minute pour éviter un `0 min`
  qui se lirait comme expiré. Aucun décompte quand l'instant est absent ou
  illisible. Le décompte est le seul chiffre du widget qui bouge sans changement
  d'état : un minuteur unique est donc armé sur la **frontière de minute** où le
  libellé change, pas un sondage à la seconde, et il est annulé au démontage.
  **Preuve par mutation** : désactiver le tick fait tomber 1 test, ne pas annuler
  le minuteur au démontage 1, arrondir au lieu de tronquer 1, retirer la borne
  zéro 1, inventer une échéance quand elle est absente 3 ; côté Python, garder
  l'échéance après le reset fait tomber 1 test et publier une échéance naïve
  également 1.
  Un test existant de `tests/test_trace.py` énumérait les types autorisés et a dû
  accepter `None`. Le bundle est reconstruit (empreinte `1b7a83f5…1e84a`, deux
  builds identiques) et `EXPECTED_SHA256` mis à jour. Suite complète : 314 tests
  Python verts, 120 tests UI verts, `tsc --noEmit` propre, `openspec validate`
  valide avec le seul avertissement pré-existant de `follow-config-card`.
- **2026-12-08** — Change clos : 94/94 tâches. Les deux validations manuelles
  restées ouvertes depuis le 2026-12-03 ont été exécutées sur une instance
  réelle et sont cochées. **8.2** — le switch adopte son identifiant
  historique, conserve l'état restauré, pilote la politique, et la carte rend
  la grille trois par ligne, les actions alignées à droite et un dessin qui
  réagit à une édition non enregistrée. **11.8** — sur une installation neuve,
  le deuxième ajout présente le formulaire thermostat, la configuration
  centrale créée au premier ajout est bien celle qu'édite la page centrale du
  tableau de bord, et une entrée dédiée enregistrée depuis cette page en est
  amorcée. Les trois paragraphes « Verification » qui annonçaient ces tâches
  comme ouvertes sont marqués comme périmés plutôt que réécrits : ils décrivent
  l'état au moment du lot qu'ils concluent. Les entrées datées du journal
  restent également inchangées pour la même raison, et leur décompte (« 71/73 »,
  « 86/88 »…) reste celui du lot concerné, non le total courant.
