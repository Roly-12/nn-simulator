# Nos sorties — activer la synchronisation en direct

Avec la synchronisation, vos sorties, idées et prénoms apparaissent en direct sur vos deux téléphones.
**Les photos et vidéos ne vont jamais sur internet** : chacun garde les siennes sur son téléphone.
Il faut un espace en ligne gratuit, chez **Supabase**. Une seule personne le crée, une seule fois (10 minutes environ).

## 1. Créer l'espace en ligne

1. Allez sur https://supabase.com, puis « Start your project ». Créez un compte (avec GitHub ou un e-mail).
2. « New project » :
   - Name : `nos-sorties`
   - Database Password : choisissez-en un et gardez-le (il ne sert pas dans l'application)
   - Region : la plus proche de chez vous (par exemple « West EU (Paris) »)
   - Puis « Create new project » et attendez une à deux minutes.

## 2. Installer la base

1. Dans le menu de gauche : **SQL Editor**, puis « New query ».
2. Copiez **tout** le contenu du fichier `sorties/supabase.sql` de ce dépôt, collez-le, puis « Run ».
   Le message « Success. No rows returned » doit s'afficher.

## 3. Simplifier les comptes (conseillé)

Menu **Authentication**, puis **Sign In / Providers** (ou « Providers »), puis **Email** : désactivez « Confirm email » et enregistrez.
Sinon, chacun devra d'abord toucher le lien reçu par e-mail avant de pouvoir se connecter.

## 4. Récupérer l'adresse et la clé publique

Menu **Project Settings**, puis **API** (ou « Data API » et « API Keys ») :

- **Project URL** : `https://xxxxxxxx.supabase.co`
- la clé **anon** (ou **publishable**) : une longue suite de caractères

N'utilisez **jamais** la clé « service_role » ou « secret » : elle donne tous les droits.
La clé publique peut être vue par tout le monde : ce sont les règles d'accès installées à l'étape 2 qui protègent vos données.

Deux possibilités :
- donnez l'adresse et la clé publique à Claude, qui les met dans `sorties/config.js` : il n'y aura rien à coller sur les téléphones ;
- ou collez-les dans l'application, sur chaque téléphone : **Réglages, Synchronisation en direct**.

## 5. Dans l'application, sur chaque téléphone

1. **Réglages, Synchronisation en direct** : entrez votre e-mail et un mot de passe, puis « Créer un compte » (chacun le sien).
2. L'un de vous appuie sur **« Créer notre espace »** : un code de 6 caractères s'affiche.
3. L'autre saisit ce code puis appuie sur **« Rejoindre son espace »**.
4. C'est fait : les sorties déjà notées sur chaque téléphone sont mises en commun, et tout se met à jour en direct.
   Une pastille en haut à droite indique l'état : « En direct », « Synchronisation… » ou « Hors ligne ».

## À savoir

- **Sans connexion**, l'application marche normalement. Les modifications attendent sur le téléphone et partent dès que le réseau revient.
- Si vous modifiez tous les deux la même sortie, c'est **la dernière modification qui est gardée**. Une sortie supprimée par l'un disparaît aussi chez l'autre.
- **Photos et vidéos** : elles restent sur le téléphone qui les a ajoutées. Si l'autre modifie la sortie, vos photos restent attachées à la sortie chez vous. Si une sortie est supprimée, ses photos et vidéos sont supprimées sur chaque téléphone.
- **Offre gratuite de Supabase** (à vérifier sur https://supabase.com/pricing : les conditions peuvent changer) : le texte de vos sorties tient très largement dans la place offerte, mais le projet est **mis en pause après une semaine sans aucune utilisation**. Dans ce cas, l'application continue de marcher hors ligne ; il suffit de se connecter sur supabase.com et d'appuyer sur « Restore project ». Rien n'est perdu.
- **La sauvegarde dans un fichier reste indispensable pour les photos et vidéos** (Réglages, Sauvegarde) : c'est la seule copie en dehors du téléphone.
