export interface CheckoutSnapshot {
  sessionKey: string;
  userId: string;
  obfuscatedAccountId: string;
  startedAt: number;
}

export interface PurchaseValidationResult {
  valid: boolean;
  reason?: string;
  sessionKey?: string;
  userId?: string;
}

export interface PurchaseEventCandidate {
  productId?: string;
  purchaseToken?: string | null;
  transactionDate?: number;
  obfuscatedAccountIdAndroid?: string | null;
}

/**
 * Gestore dell'associazione tra checkout e sessione utente per Google Play Billing.
 * Implementa una strategia rigorosamente fail-closed:
 * - Ogni checkout è associato alla sessione che lo ha avviato.
 * - Non consente MAI l'attribuzione di un acquisto a una sessione diversa o a un fallback sulla sessione corrente.
 * - Scarta eventi di acquisto se manca lo snapshot originario o se la sessione è cambiata (logout/cambio account).
 * - Rileva e scarta acquisti obsoleti o appartenenti ad altri account tramite obfuscatedAccountId e timestamp.
 */
export class BillingSessionManager {
  private activeCheckout: CheckoutSnapshot | null = null;
  private invalidatedSessionKeys = new Set<string>();

  /**
   * Registra l'avvio di un checkout per la sessione attiva.
   */
  startCheckout(
    sessionKey: string,
    userId: string,
    obfuscatedAccountId: string,
  ): CheckoutSnapshot {
    if (!sessionKey || !userId || !obfuscatedAccountId) {
      throw new Error(
        'Parametri di sessione o obfuscatedAccountId non validi per l\'avvio del checkout.',
      );
    }

    const snapshot: CheckoutSnapshot = {
      sessionKey,
      userId,
      obfuscatedAccountId: obfuscatedAccountId.trim(),
      startedAt: Date.now(),
    };

    this.activeCheckout = snapshot;
    return snapshot;
  }

  /**
   * Restituisce il checkout attivo corrente, se presente.
   */
  getActiveCheckout(): CheckoutSnapshot | null {
    return this.activeCheckout;
  }

  /**
   * Invalida esplicitamente un checkout (ad esempio su logout o interruzione).
   */
  invalidateCheckout(sessionKeyToInvalidate?: string): void {
    if (this.activeCheckout) {
      this.invalidatedSessionKeys.add(this.activeCheckout.sessionKey);
      this.activeCheckout = null;
    }
    if (sessionKeyToInvalidate) {
      this.invalidatedSessionKeys.add(sessionKeyToInvalidate);
    }
  }

  /**
   * Notifica il cambio della sessione attiva (logout o login di un nuovo account).
   */
  onSessionChange(newSessionKey: string | null): void {
    if (this.activeCheckout && this.activeCheckout.sessionKey !== newSessionKey) {
      this.invalidatedSessionKeys.add(this.activeCheckout.sessionKey);
      this.activeCheckout = null;
    }
  }

  /**
   * Valida un evento di acquisto ricevuto da Google Play.
   *
   * Regole di sicurezza:
   * 1. Deve esistere un checkout attivo avviato nell'app (`activeCheckout !== null`).
   * 2. `activeCheckout.sessionKey` deve coincidere rigorosamente con `currentActiveSession`.
   * 3. `activeCheckout.sessionKey` non deve appartenere alle sessioni invalidate.
   * 4. L'evento deve contenere obbligatoriamente obfuscatedAccountIdAndroid e coincidere con activeCheckout.obfuscatedAccountId.
   * 5. Se `transactionDate` dell'evento è precedente all'avvio del checkout corrente, viene scartato per prevenire
   *    che eventi ritardati di un account A precedente vengano attribuiti al nuovo checkout di un account B.
   */
  validatePurchaseEvent(
    purchase: PurchaseEventCandidate,
    currentActiveSession: string | null,
  ): PurchaseValidationResult {
    // 1. Snapshot originario assente
    if (!this.activeCheckout) {
      return {
        valid: false,
        reason: 'NO_ACTIVE_CHECKOUT: Nessun checkout originario registrato per questo acquisto.',
      };
    }

    // 2. Sessione attiva assente o disallineata dalla sessione che ha avviato il checkout
    if (!currentActiveSession || currentActiveSession !== this.activeCheckout.sessionKey) {
      return {
        valid: false,
        reason: 'SESSION_MISMATCH: La sessione attiva non coincide con la sessione che ha avviato il checkout.',
      };
    }

    // 3. Sessione invalidata da logout o cambio utente
    if (this.invalidatedSessionKeys.has(this.activeCheckout.sessionKey)) {
      return {
        valid: false,
        reason: 'SESSION_INVALIDATED: Il checkout appartiene a una sessione invalidata.',
      };
    }

    // 4. Verifica identificativo account (obfuscatedAccountId): obbligatorio ed esclusivo
    // Utilizza esclusivamente purchase.obfuscatedAccountIdAndroid fornito dal bridge nativo
    const expectedAccountId = this.activeCheckout.obfuscatedAccountId;
    const eventAccountId = purchase.obfuscatedAccountIdAndroid?.trim() || null;

    if (!eventAccountId) {
      return {
        valid: false,
        reason: 'MISSING_ACCOUNT_ID: L\'evento dello store non contiene obfuscatedAccountIdAndroid. Strategia fail-closed: evento scartato per prevenire cross-attribution.',
      };
    }

    if (eventAccountId !== expectedAccountId) {
      return {
        valid: false,
        reason: `ACCOUNT_ID_MISMATCH: L'acquisto appartiene a un account diverso (atteso: ${expectedAccountId}, ricevuto: ${eventAccountId}).`,
      };
    }

    // 5. Controllo temporale aggiuntivo: scarta eventi antecedenti all'avvio del checkout corrente.
    // NOTA: il timestamp è una protezione aggiuntiva e non sostituisce mai l'account ID.
    if (purchase.transactionDate && this.activeCheckout.startedAt) {
      // Tolleranza di 5000 ms per eventuale disallineamento clock locale/store
      if (purchase.transactionDate < this.activeCheckout.startedAt - 5000) {
        return {
          valid: false,
          reason: `STALE_TRANSACTION: La data dell'acquisto (${purchase.transactionDate}) è anteriore all'avvio del checkout (${this.activeCheckout.startedAt}).`,
        };
      }
    }

    return {
      valid: true,
      sessionKey: this.activeCheckout.sessionKey,
      userId: this.activeCheckout.userId,
    };
  }

  /**
   * Conclude il checkout attivo dopo la verifica andata a buon fine.
   */
  completeCheckout(): void {
    this.activeCheckout = null;
  }
}
