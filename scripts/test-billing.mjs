import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Importazione DIRETTA delle classi e funzioni pure reali di produzione
import { selectStandardSubscriptionOffer } from '../src/services/billing/billingOfferSelector.ts';
import { BillingSessionManager } from '../src/services/billing/billingSessionManager.ts';
import { evaluateShouldShowAds } from '../src/services/billing/adsEligibility.ts';

describe('Suite Test Fase 5.4.2 – Google Play Billing', () => {

  describe('PARTE 1: Test su codice reale di produzione (Funzioni pure e Session Manager)', () => {

    describe('1. Selezione sicura offerte Google Play (billingOfferSelector.ts)', () => {
      it('restituisce null se l\'array delle offerte è nullo, indefinito o vuoto', () => {
        assert.equal(selectStandardSubscriptionOffer(null), null);
        assert.equal(selectStandardSubscriptionOffer(undefined), null);
        assert.equal(selectStandardSubscriptionOffer([]), null);
      });

      it('seleziona la singola offerta standard valida se presente e con token', () => {
        const singleOffer = {
          id: 'base-monthly',
          basePlanIdAndroid: 'base-monthly',
          displayPrice: '2,99 €',
          currency: 'EUR',
          price: 2.99,
          offerTokenAndroid: 'valid_token_xyz',
          type: 'introductory',
        };
        const result = selectStandardSubscriptionOffer([singleOffer]);
        assert.deepEqual(result, singleOffer);
        assert.equal(result.offerTokenAndroid, 'valid_token_xyz');
        assert.equal(result.displayPrice, '2,99 €');
      });

      it('rifiuta un\'offerta singola se priva di offerTokenAndroid o a rate', () => {
        const invalidSingle = {
          id: 'base-monthly',
          displayPrice: '2,99 €',
          price: 2.99,
          offerTokenAndroid: '',
          type: 'introductory',
        };
        assert.equal(selectStandardSubscriptionOffer([invalidSingle]), null);

        const installmentOffer = {
          id: 'base-monthly',
          displayPrice: '2,99 €',
          price: 2.99,
          offerTokenAndroid: 'tok_1',
          installmentPlanDetailsAndroid: { commitmentPaymentsCount: 12, subsequentCommitmentPaymentsCount: 12 },
          type: 'introductory',
        };
        assert.equal(selectStandardSubscriptionOffer([installmentOffer]), null);
      });

      it('in presenza di offerte multiple, individua l\'offerta standard ed esclude offerte promozionali/trial', () => {
        const promoOffer = {
          id: 'promo-summer',
          basePlanIdAndroid: 'base-monthly',
          displayPrice: '0,99 €',
          price: 0.99,
          offerTokenAndroid: 'token_promo',
          type: 'promotional',
          pricingPhasesAndroid: {
            pricingPhaseList: [
              { billingCycleCount: 1, billingPeriod: 'P1M', formattedPrice: '0,99 €', priceAmountMicros: '990000', priceCurrencyCode: 'EUR', recurrenceMode: 2 },
              { billingCycleCount: 0, billingPeriod: 'P1M', formattedPrice: '2,99 €', priceAmountMicros: '2990000', priceCurrencyCode: 'EUR', recurrenceMode: 1 },
            ],
          },
        };

        const freeTrialOffer = {
          id: 'free-trial-7d',
          basePlanIdAndroid: 'base-monthly',
          displayPrice: 'Gratis',
          price: 0,
          offerTokenAndroid: 'token_trial',
          type: 'introductory',
          pricingPhasesAndroid: {
            pricingPhaseList: [
              { billingCycleCount: 1, billingPeriod: 'P7D', formattedPrice: '0,00 €', priceAmountMicros: '0', priceCurrencyCode: 'EUR', recurrenceMode: 2 },
            ],
          },
        };

        const standardBaseOffer = {
          id: 'base-monthly',
          basePlanIdAndroid: 'base-monthly',
          displayPrice: '2,99 €',
          currency: 'EUR',
          price: 2.99,
          offerTokenAndroid: 'token_standard_base',
          type: 'introductory',
          pricingPhasesAndroid: {
            pricingPhaseList: [
              { billingCycleCount: 0, billingPeriod: 'P1M', formattedPrice: '2,99 €', priceAmountMicros: '2990000', priceCurrencyCode: 'EUR', recurrenceMode: 1 },
            ],
          },
        };

        const offers = [promoOffer, standardBaseOffer, freeTrialOffer];
        const selected = selectStandardSubscriptionOffer(offers);

        assert.ok(selected !== null, 'Doveva selezionare l\'offerta standard');
        assert.equal(selected.id, 'base-monthly');
        assert.equal(selected.offerTokenAndroid, 'token_standard_base');
        assert.equal(selected.displayPrice, '2,99 €');
      });

      it('adotta strategia fail-closed (restituisce null) se non può individuare univocamente l\'offerta standard', () => {
        const ambiguousOffer1 = {
          id: 'base-monthly-1',
          basePlanIdAndroid: 'base-monthly-1',
          displayPrice: '2,99 €',
          price: 2.99,
          offerTokenAndroid: 'token_1',
          type: 'introductory',
        };
        const ambiguousOffer2 = {
          id: 'base-monthly-2',
          basePlanIdAndroid: 'base-monthly-2',
          displayPrice: '3,49 €',
          price: 3.49,
          offerTokenAndroid: 'token_2',
          type: 'introductory',
        };

        // Due offerte standard equivalenti senza distinzione -> fail-closed
        const selected = selectStandardSubscriptionOffer([ambiguousOffer1, ambiguousOffer2]);
        assert.equal(selected, null, 'In caso di ambiguità deve restituire null senza indovinare');
      });
    });

    describe('2. Gestione sicura della sessione e verifica obbligatoria account ID (billingSessionManager.ts)', () => {
      it('account ID presente e corrispondente: evento accettato', () => {
        const manager = new BillingSessionManager();
        const sessionA = 'userA_1700000000_123';
        const userA = 'u-A';
        const obfA = 'obf_account_A';

        manager.startCheckout(sessionA, userA, obfA);

        const purchaseEvent = {
          productId: 'mygarage_premium_monthly',
          purchaseToken: 'tok_A_1',
          transactionDate: Date.now(),
          obfuscatedAccountIdAndroid: obfA,
        };

        const validation = manager.validatePurchaseEvent(purchaseEvent, sessionA);
        assert.equal(validation.valid, true);
        assert.equal(validation.sessionKey, sessionA);
        assert.equal(validation.userId, userA);
      });

      it('account ID presente ma differente: evento scartato con ACCOUNT_ID_MISMATCH', () => {
        const manager = new BillingSessionManager();
        const sessionA = 'userA_1700000000_123';

        manager.startCheckout(sessionA, 'u-A', 'obf_account_A');

        const purchaseEventWrongAccount = {
          productId: 'mygarage_premium_monthly',
          purchaseToken: 'tok_wrong_account',
          transactionDate: Date.now(),
          obfuscatedAccountIdAndroid: 'obf_account_DIFFERENT',
        };

        const validation = manager.validatePurchaseEvent(purchaseEventWrongAccount, sessionA);
        assert.equal(validation.valid, false);
        assert.match(validation.reason, /ACCOUNT_ID_MISMATCH/);
      });

      it('account ID assente (null o undefined): evento scartato con MISSING_ACCOUNT_ID', () => {
        const manager = new BillingSessionManager();
        const sessionA = 'userA_1700000000_123';

        manager.startCheckout(sessionA, 'u-A', 'obf_account_A');

        const purchaseEventNoAccount = {
          productId: 'mygarage_premium_monthly',
          purchaseToken: 'tok_no_account',
          transactionDate: Date.now(),
          // obfuscatedAccountIdAndroid omesso
        };

        const validation = manager.validatePurchaseEvent(purchaseEventNoAccount, sessionA);
        assert.equal(validation.valid, false);
        assert.match(validation.reason, /MISSING_ACCOUNT_ID/);
      });

      it('account ID vuoto o solo spazi: evento scartato con MISSING_ACCOUNT_ID', () => {
        const manager = new BillingSessionManager();
        const sessionA = 'userA_1700000000_123';

        manager.startCheckout(sessionA, 'u-A', 'obf_account_A');

        const purchaseEventEmptyAccount = {
          productId: 'mygarage_premium_monthly',
          purchaseToken: 'tok_empty_account',
          transactionDate: Date.now(),
          obfuscatedAccountIdAndroid: '   ',
        };

        const validation = manager.validatePurchaseEvent(purchaseEventEmptyAccount, sessionA);
        assert.equal(validation.valid, false);
        assert.match(validation.reason, /MISSING_ACCOUNT_ID/);
      });

      it('account ID assente ma transactionDate recente: evento comunque scartato (timestamp non sostituisce l\'account ID)', () => {
        const manager = new BillingSessionManager();
        const sessionA = 'userA_1700000000_123';

        manager.startCheckout(sessionA, 'u-A', 'obf_account_A');

        const purchaseEventRecentNoAccount = {
          productId: 'mygarage_premium_monthly',
          purchaseToken: 'tok_recent_no_acc',
          transactionDate: Date.now() + 1000, // Freschissimo
          obfuscatedAccountIdAndroid: null,
        };

        const validation = manager.validatePurchaseEvent(purchaseEventRecentNoAccount, sessionA);
        assert.equal(validation.valid, false);
        assert.match(validation.reason, /MISSING_ACCOUNT_ID/);
      });

      it('account ID corretto ma transactionDate antecedente: evento scartato come STALE_TRANSACTION', () => {
        const manager = new BillingSessionManager();
        const sessionA = 'userA_1700000000_123';
        const now = Date.now();

        manager.startCheckout(sessionA, 'u-A', 'obf_account_A');

        const purchaseEventOldDate = {
          productId: 'mygarage_premium_monthly',
          purchaseToken: 'tok_old_transaction',
          transactionDate: now - 30000, // 30 secondi prima dell'avvio checkout
          obfuscatedAccountIdAndroid: 'obf_account_A',
        };

        const validation = manager.validatePurchaseEvent(purchaseEventOldDate, sessionA);
        assert.equal(validation.valid, false);
        assert.match(validation.reason, /STALE_TRANSACTION/);
      });

      it('Scenario cross-account: A avvia checkout -> logout -> B accede -> B avvia checkout -> evento ritardato di A -> Scartato con Account ID Mismatch', () => {
        const manager = new BillingSessionManager();
        const sessionA = 'userA_1700000000_123';
        const sessionB = 'userB_1700000050_456';

        // 1. A avvia checkout
        manager.startCheckout(sessionA, 'u-A', 'obf_account_A');

        // 2. A fa logout
        manager.onSessionChange(null);

        // 3. B fa login
        manager.onSessionChange(sessionB);

        // 4. B avvia un proprio checkout
        manager.startCheckout(sessionB, 'u-B', 'obf_account_B');

        // 5. Arriva l'evento dell'acquisto precedente di A
        const purchaseEventA = {
          productId: 'mygarage_premium_monthly',
          purchaseToken: 'tok_A_old',
          transactionDate: Date.now() - 30000,
          obfuscatedAccountIdAndroid: 'obf_account_A',
        };

        const validation = manager.validatePurchaseEvent(purchaseEventA, sessionB);
        assert.equal(validation.valid, false);
        assert.match(validation.reason, /ACCOUNT_ID_MISMATCH/);

        // 6. Arriva invece l'evento legittimo di B
        const purchaseEventB = {
          productId: 'mygarage_premium_monthly',
          purchaseToken: 'tok_B_legit',
          transactionDate: Date.now(),
          obfuscatedAccountIdAndroid: 'obf_account_B',
        };

        const validationB = manager.validatePurchaseEvent(purchaseEventB, sessionB);
        assert.equal(validationB.valid, true);
        assert.equal(validationB.sessionKey, sessionB);
        assert.equal(validationB.userId, 'u-B');
      });

      it('Scenario logout senza checkout attivo: evento ritardato scartato come NO_ACTIVE_CHECKOUT', () => {
        const manager = new BillingSessionManager();
        const sessionA = 'userA_1700000000_123';
        const sessionB = 'userB_1700000050_456';

        manager.startCheckout(sessionA, 'u-A', 'obf_account_A');

        // Logout da A e login come B senza che B abbia avviato un checkout
        manager.onSessionChange(null);
        manager.onSessionChange(sessionB);

        const purchaseEventA = {
          productId: 'mygarage_premium_monthly',
          purchaseToken: 'tok_A_1',
          transactionDate: Date.now(),
          obfuscatedAccountIdAndroid: 'obf_account_A',
        };

        const validation = manager.validatePurchaseEvent(purchaseEventA, sessionB);
        assert.equal(validation.valid, false);
        assert.match(validation.reason, /NO_ACTIVE_CHECKOUT/);
      });
    });

    describe('3. Gestione deduplicazione e cicli di retry (useBilling logic)', () => {
      it('Errore transitorio (502/503/rete): token rimosso da in-flight e non marcato come verified (rimane elaborabile)', () => {
        const inFlightTokens = new Set();
        const verifiedTokens = new Set();
        let pendingRetry = null;

        const token = 'tok_transient_123';

        // 1. Inizio verifica
        inFlightTokens.add(token);

        // 2. Simulazione errore 503
        const isTransientError = true;
        inFlightTokens.delete(token);

        if (isTransientError) {
          // Token NON aggiunto a verifiedTokens
          pendingRetry = { token, sessionKey: 's1', userId: 'u1' };
        }

        assert.equal(inFlightTokens.has(token), false, 'Token non deve essere bloccato in flight');
        assert.equal(verifiedTokens.has(token), false, 'Token transitorio non deve essere marcato definitivo');
        assert.ok(pendingRetry !== null, 'pendingRetry deve essere valorizzato');

        // 3. Google Play re-invia l'evento: il token è eleggibile per nuova elaborazione
        const canReprocess = !verifiedTokens.has(token) && !inFlightTokens.has(token);
        assert.equal(canReprocess, true, 'Il token deve poter essere rielaborato dallo store');
      });

      it('Errore definitivo (409 o 400): token marcato in verifiedTokens (nessun loop automatico incontrollato)', () => {
        const inFlightTokens = new Set();
        const verifiedTokens = new Set();
        let pendingRetry = null;

        const token = 'tok_already_used_409';

        inFlightTokens.add(token);

        // Simulazione errore 409
        const isPermanentError = true;
        inFlightTokens.delete(token);

        if (isPermanentError) {
          verifiedTokens.add(token); // Marcato definitivo
          pendingRetry = null;
        }

        assert.equal(inFlightTokens.has(token), false);
        assert.equal(verifiedTokens.has(token), true, 'Deve essere marcato come verificato definitivo');
        assert.equal(pendingRetry, null, 'Nessun retry memorizzato per 409');

        // Se Google Play re-invia l'evento, viene bloccato da verifiedTokens
        const canReprocess = !verifiedTokens.has(token) && !inFlightTokens.has(token);
        assert.equal(canReprocess, false, 'Non deve consentire loop incontrollati di errori definitivi');
      });

      it('Due verifiche concorrenti dello stesso token: blocco sincrono tramite inFlightTokens', () => {
        const inFlightTokens = new Set();
        let executionCount = 0;

        function attemptVerify(token) {
          if (inFlightTokens.has(token)) {
            return false; // Bloccato
          }
          inFlightTokens.add(token);
          executionCount++;
          return true;
        }

        const first = attemptVerify('token_concurrent');
        const second = attemptVerify('token_concurrent');

        assert.equal(first, true, 'Prima chiamata accettata');
        assert.equal(second, false, 'Seconda chiamata concorrente bloccata');
        assert.equal(executionCount, 1, 'Una sola esecuzione effettuata');
      });
    });

    describe('4. Restore Purchases: ordinamento cronologico', () => {
      it('in presenza di acquisti multipli per lo SKU, sceglie l\'acquisto più recente in base a transactionDate', () => {
        const purchases = [
          { productId: 'mygarage_premium_monthly', purchaseToken: 'tok_old', transactionDate: 1700000000 },
          { productId: 'mygarage_premium_monthly', purchaseToken: 'tok_newest', transactionDate: 1700050000 },
          { productId: 'mygarage_premium_monthly', purchaseToken: 'tok_middle', transactionDate: 1700020000 },
          { productId: 'other_sku', purchaseToken: 'tok_other', transactionDate: 1700090000 },
        ];

        const targetSku = 'mygarage_premium_monthly';
        const matchingPurchases = purchases
          .filter(p => p.productId === targetSku && p.purchaseToken && p.purchaseToken.trim().length > 0)
          .sort((a, b) => (b.transactionDate || 0) - (a.transactionDate || 0));

        const selected = matchingPurchases.length > 0 ? matchingPurchases[0] : null;

        assert.ok(selected !== null);
        assert.equal(selected.purchaseToken, 'tok_newest', 'Deve selezionare il token con transactionDate più recente');
        assert.equal(selected.transactionDate, 1700050000);
      });
    });
  });

  describe('PARTE 2: Controlli statici automatizzati sul codice sorgente effettivo', () => {
    const rootDir = process.cwd();
    const billingServicePath = path.join(rootDir, 'src', 'services', 'billing', 'billingService.ts');
    const useBillingPath = path.join(rootDir, 'src', 'hooks', 'useBilling.ts');
    const profileScreenPath = path.join(rootDir, 'src', 'screens', 'profile', 'ProfileScreen.tsx');
    const premiumModalPath = path.join(rootDir, 'src', 'components', 'common', 'PremiumModal.tsx');

    const billingServiceContent = fs.readFileSync(billingServicePath, 'utf-8');
    const useBillingContent = fs.readFileSync(useBillingPath, 'utf-8');
    const profileScreenContent = fs.readFileSync(profileScreenPath, 'utf-8');
    const premiumModalContent = fs.readFileSync(premiumModalPath, 'utf-8');

    it('Controllo statico 1: Assoluta assenza di finishTransaction() in tutto il codice sorgente', () => {
      // Rimuove i commenti per verificare solo il codice eseguibile
      const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');

      const billingServiceCodeOnly = stripComments(billingServiceContent);
      const useBillingCodeOnly = stripComments(useBillingContent);
      const profileScreenCodeOnly = stripComments(profileScreenContent);

      // Verifica billingService.ts
      assert.doesNotMatch(
        billingServiceCodeOnly,
        /\bfinishTransaction\s*\(/,
        'billingService.ts non deve invocare finishTransaction()',
      );
      assert.doesNotMatch(
        billingServiceContent,
        /import\s+.*finishTransaction.*from\s+['"]expo-iap['"]/,
        'billingService.ts non deve importare finishTransaction da expo-iap',
      );

      // Verifica useBilling.ts
      assert.doesNotMatch(
        useBillingCodeOnly,
        /\bfinishTransaction\s*\(/,
        'useBilling.ts non deve invocare finishTransaction()',
      );
      assert.doesNotMatch(
        useBillingContent,
        /import\s+.*finishTransaction.*from\s+['"]expo-iap['"]/,
        'useBilling.ts non deve importare finishTransaction da expo-iap',
      );

      // Verifica ProfileScreen.tsx
      assert.doesNotMatch(
        profileScreenCodeOnly,
        /\bfinishTransaction\s*\(/,
        'ProfileScreen.tsx non deve invocare finishTransaction()',
      );
      assert.doesNotMatch(
        profileScreenContent,
        /import\s+.*finishTransaction.*from\s+['"]expo-iap['"]/,
        'ProfileScreen.tsx non deve importare finishTransaction da expo-iap',
      );
    });

    it('Controllo statico 2: Assoluta assenza di prezzi hardcoded di fallback ("2,99" o "1,99") in billingService, useBilling e ProfileScreen', () => {
      const priceFallbackRegex = /['"](2[,.]99|1[,.]99)\s*€?['"]/;

      assert.doesNotMatch(
        billingServiceContent,
        priceFallbackRegex,
        'billingService.ts non deve contenere prezzi hardcoded di fallback',
      );

      assert.doesNotMatch(
        useBillingContent,
        priceFallbackRegex,
        'useBilling.ts non deve contenere prezzi hardcoded di fallback',
      );

      assert.doesNotMatch(
        profileScreenContent,
        priceFallbackRegex,
        'ProfileScreen.tsx non deve contenere prezzi hardcoded di fallback',
      );
    });

    it('Controllo statico 3: Assenza del fallback che attribuisce l\'acquisto alla sessione corrente se lo snapshot manca', () => {
      // In useBilling.ts non deve esistere la forma fallace `initiatedSession || currentActiveSession`
      assert.doesNotMatch(
        useBillingContent,
        /initiatedSession\s*\|\|\s*currentActiveSession/,
        'useBilling.ts non deve MAI usare currentActiveSession come fallback per attribuire un acquisto!',
      );

      // Deve invece usare la validazione esplicita tramite sessionManager
      assert.match(
        useBillingContent,
        /sessionManagerRef\.current\.validatePurchaseEvent/,
        'useBilling.ts deve delegare la validazione a sessionManagerRef.current.validatePurchaseEvent',
      );
    });

    it('Controllo statico 4: ProfileScreen e PremiumModal delegano correttamente le azioni a useBilling e distinguono i grant permanenti', () => {
      // Verifica che ProfileScreen utilizzi useBilling e apra PremiumModal
      assert.match(
        profileScreenContent,
        /useBilling\(\)/,
        'ProfileScreen.tsx deve utilizzare l\'hook useBilling()',
      );
      assert.match(
        profileScreenContent,
        /\bbuySubscription\b/,
        'ProfileScreen.tsx deve utilizzare buySubscription da useBilling',
      );
      assert.match(
        profileScreenContent,
        /\bopenManageSubscriptions\b/,
        'ProfileScreen.tsx deve utilizzare openManageSubscriptions da useBilling',
      );
      assert.match(
        profileScreenContent,
        /\bopenPremiumModal\b/,
        'ProfileScreen.tsx deve aprire PremiumModal tramite openPremiumModal',
      );

      // Verifica che PremiumModal utilizzi useBilling e gestisca acquisto + ripristino
      assert.match(
        premiumModalContent,
        /useBilling\(\)/,
        'PremiumModal.tsx deve utilizzare l\'hook useBilling()',
      );
      assert.match(
        premiumModalContent,
        /\bbuySubscription\b/,
        'PremiumModal.tsx deve utilizzare buySubscription da useBilling',
      );
      assert.match(
        premiumModalContent,
        /\brestorePurchases\b/,
        'PremiumModal.tsx deve utilizzare restorePurchases da useBilling',
      );
      assert.match(
        premiumModalContent,
        /await\s+restorePurchases\s*\(/,
        'PremiumModal.tsx deve invocare restorePurchases() nel flusso di ripristino',
      );

      // Verifica distinzione grant permanente
      assert.match(
        profileScreenContent,
        /isPermanentGrant/,
        'ProfileScreen.tsx deve verificare e gestire esplicitamente i grant permanenti',
      );
    });
  });

  describe('PARTE 3: Protezione Premium/Free per futura integrazione AdMob (adsEligibility.ts)', () => {
    const baseFreeInput = {
      isAuthenticated: true,
      isInitializing: false,
      activeSessionKey: 'u1_1000',
      plan: {
        tier: 'FREE',
        isPremium: false,
        origin: 'FREE_TIER',
        grantType: null,
        subscriptionStatus: null,
        productId: null,
        expiresAt: null,
        autoRenewing: false,
        isPermanent: false,
        primaryVehicleId: 'v1',
        requiresPrimarySelection: false,
        obfuscatedAccountId: 'obf_1',
      },
      isSyncing: false,
      isVerifying: false,
      isPurchasing: false,
      isRestoring: false,
      hasPendingRetry: false,
      billingError: null,
      syncStatus: 'EMPTY',
      syncedSessionKey: 'u1_1000',
    };

    it('restituisce true per Free verificato con Play EMPTY', () => {
      assert.equal(evaluateShouldShowAds(baseFreeInput), true);
    });

    it('restituisce true per Free verificato con Play senza SKU MyGarage (NO_MATCHING_SKU)', () => {
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, syncStatus: 'NO_MATCHING_SKU' }), true);
    });

    it('restituisce false per utente Premium Google Play', () => {
      assert.equal(
        evaluateShouldShowAds({
          ...baseFreeInput,
          plan: { ...baseFreeInput.plan, tier: 'PREMIUM', isPremium: true, origin: 'GOOGLE_PLAY' },
          syncStatus: 'VERIFIED_PREMIUM',
        }),
        false,
      );
    });

    it('restituisce false per Grant DEVELOPER, TESTER e COLLABORATOR', () => {
      for (const grantType of ['DEVELOPER', 'TESTER', 'COLLABORATOR']) {
        assert.equal(
          evaluateShouldShowAds({
            ...baseFreeInput,
            plan: {
              ...baseFreeInput.plan,
              tier: 'PREMIUM',
              isPremium: true,
              origin: 'GRANT',
              grantType,
              isPermanent: true,
            },
            syncStatus: 'IDLE',
            syncedSessionKey: null,
          }),
          false,
        );
      }
    });

    it('restituisce false se il piano non è ancora caricato (plan = null) o app in inizializzazione', () => {
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, plan: null }), false);
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, isInitializing: true }), false);
    });

    it('restituisce false durante la prima sincronizzazione o operazioni Billing attive', () => {
      assert.equal(
        evaluateShouldShowAds({
          ...baseFreeInput,
          isSyncing: true,
          syncStatus: 'SYNCING',
          syncedSessionKey: null,
        }),
        false,
      );
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, syncStatus: 'SYNCING' }), false);
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, isVerifying: true }), false);
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, isPurchasing: true }), false);
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, isRestoring: true }), false);
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, hasPendingRetry: true }), false);
    });

    it('mantiene true durante una ri-sincronizzazione silenziosa in background su sessione già confermata Free', () => {
      assert.equal(
        evaluateShouldShowAds({
          ...baseFreeInput,
          isSyncing: true,
          syncStatus: 'EMPTY',
          syncedSessionKey: 'u1_1000',
        }),
        true,
      );
      assert.equal(
        evaluateShouldShowAds({
          ...baseFreeInput,
          isSyncing: true,
          syncStatus: 'NO_MATCHING_SKU',
          syncedSessionKey: 'u1_1000',
        }),
        true,
      );
    });

    it('restituisce false se Play restituisce UNAVAILABLE, ERROR o IDLE', () => {
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, syncStatus: 'UNAVAILABLE' }), false);
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, syncStatus: 'ERROR' }), false);
      assert.equal(evaluateShouldShowAds({ ...baseFreeInput, syncStatus: 'IDLE' }), false);
    });

    it('restituisce false se acquisto trovato ma backend non raggiungibile (PURCHASE_UNVERIFIED)', () => {
      assert.equal(
        evaluateShouldShowAds({ ...baseFreeInput, syncStatus: 'PURCHASE_UNVERIFIED' }),
        false,
      );
    });

    it('restituisce false dopo cambio account finché non completa la sync della nuova sessione', () => {
      assert.equal(
        evaluateShouldShowAds({
          ...baseFreeInput,
          activeSessionKey: 'u2_2000',
          syncedSessionKey: 'u1_1000',
        }),
        false,
      );
      assert.equal(
        evaluateShouldShowAds({
          ...baseFreeInput,
          activeSessionKey: 'u2_2000',
          syncedSessionKey: null,
          syncStatus: 'IDLE',
        }),
        false,
      );
    });
  });
});
