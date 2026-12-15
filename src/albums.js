// Albums rangés à la main, par identifiants d'animés AniList. Les autres séries se regroupent seules
// (saisons et suites liées dans AniList). Deux groupes d'ici ne se mélangent jamais, même si un
// épisode croisé les relie ; un animé absent d'ici rejoint le groupe auquel AniList le relie.
// name : titre de l'album ; sans lui, c'est le titre du premier animé.
'use strict';
module.exports = [
  // Universal Century : tous dans « Gundam », la série exacte est dans la fiche du personnage
  { name: 'Gundam', ids: [80, 1090, 1091, 1092, 85, 86, 87, 88, 2695, 89, 3288, 6336, 21658, 21458, 99547, 101554, 105595] },
  { ids: [96] }, // G Gundam
  { ids: [90, 2273] }, // Wing
  { ids: [92] }, // X
  { ids: [95] }, // Turn A
  { ids: [93, 94] }, // SEED
  { ids: [2581, 3927] }, // 00
  { ids: [10808] }, // AGE
  { ids: [20658] }, // Reconguista in G
  { ids: [19319, 20739] }, // Build Fighters
  { ids: [101036, 102622, 110786, 114233] }, // Build Divers
  { ids: [21268, 21749] }, // Iron-Blooded Orphans
  { ids: [139274, 155158] }, // The Witch from Mercury
  { ids: [104454, 110178] }, // Isekai Quartet
  { name: 'Black Rock Shooter', ids: [11285, 139303] }, // série de 2012 et Dawn Fall
  // Saisons que AniList ne relie pas entre elles ici : le film ou la saison du milieu manque dans la liste
  { ids: [457, 20526, 20595, 20751, 21008] }, // Mushishi
  { ids: [356, 6922, 10012, 10087, 11741, 14829, 19603, 20467, 20792, 20845, 21379, 97815, 20791, 98035, 21717, 21718, 21719, 103276, 103275, 166617] }, // Fate
  { ids: [75, 17080] }, // Sōkyū no Fafner
  { ids: [21613, 135865] }, // Saga of Tanya the Evil
  { ids: [114535, 162669] }, // To Your Eternity
  { ids: [527, 19291, 20159, 21356, 21651, 97634, 97635, 112153, 113932, 138699, 145813, 158871] }, // Pokémon
  // Une franchise = un album, même quand AniList ne relie pas ses séries entre elles
  { name: 'Yu-Gi-Oh!', ids: [550, 481, 482, 3972, 10015, 15489, 20552, 98231, 114072, 142842] }, // toutes les séries ; films et spéciaux se relient seuls
  { name: 'Beyblade', ids: [288, 5962, 21236, 102934, 165159] }, // série d'origine, Metal, Burst, BeyWarriors, X
  { ids: [967, 198720] }, // Ken le Survivant
  { name: 'Inazuma Eleven', ids: [5231, 10507, 13261, 18097, 21879, 104077, 180806] },
  { name: "Nadia, le secret de l'eau bleue", ids: [1251, 1252, 104067, 3381] },
];
