/**
 * Utility per la navigazione condivisa tra stack e tab.
 */

let premiumModalOpener: (() => void) | null = null;

/**
 * Registra la funzione globale per l'apertura diretta del PremiumModal condiviso.
 */
export const registerPremiumModalOpener = (opener: (() => void) | null) => {
  premiumModalOpener = opener;
};

/**
 * Conduce l'utente al flusso Premium:
 * - Se registrato il PremiumModal condiviso, apre direttamente il modal/overlay senza cambiare schermata.
 * - In fallback, naviga verso la sezione Profilo.
 */
export const navigateToPremium = (navigation?: any) => {
  if (premiumModalOpener) {
    premiumModalOpener();
    return;
  }
  if (!navigation) return;
  try {
    // Navigazione verso il tab ProfileTab annidato dentro MainTabs
    navigation.navigate('MainTabs', { screen: 'ProfileTab' });
  } catch {
    try {
      navigation.navigate('ProfileTab');
    } catch (err) {
      console.warn('[Navigation] Impossibile navigare a ProfileTab:', err);
    }
  }
};
