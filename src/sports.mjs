// Order is part of the data format of public/courts.json: only ever append.
export const SPORTS = [
  ["basketball", "Korvpall", "Basketball"],
  ["soccer", "Jalgpall", "Football"],
  ["tennis", "Tennis", "Tennis"],
  ["beachvolleyball", "Rannavolle", "Beach volleyball"],
  ["volleyball", "Võrkpall", "Volleyball"],
  ["table_tennis", "Lauatennis", "Table tennis"],
  ["padel", "Padel", "Padel"],
  ["badminton", "Sulgpall", "Badminton"],
  ["ice_hockey", "Jäähoki", "Ice hockey"],
  ["pickleball", "Pickleball", "Pickleball"],
  ["petanque", "Petank", "Pétanque"],
  ["beachtennis", "Rannatennis", "Beach tennis"],
  ["handball", "Käsipall", "Handball"],
  ["futsal", "Saalijalgpall", "Futsal"],
  ["floorball", "Saalihoki", "Floorball"],
  ["chess", "Male", "Chess"],
  ["baseball", "Pesapall", "Baseball"],
  ["squash", "Squash", "Squash"],
  ["other", "Muu mäng", "Other game"],
];
export const SPORT_KEYS = SPORTS.map((s) => s[0]);
