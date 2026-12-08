import { Injectable, NotFoundException } from '@nestjs/common';
import { EFlags } from '@shared-interfaces/flags';
import { SettingsDocument } from '../firestore/firestore.documents';
import { FirestoreStore } from '../firestore/firestore.store';
import { SettingsDto } from './settings.dto';

@Injectable()
export class SettingsService {
  constructor(private readonly store: FirestoreStore) {}

  async generalSettings(): Promise<SettingsDocument> {
    const current = await this.store.get('settings', 1);
    if (current) return current;

    return this.store.transaction(async tx => {
      const settings = await this.store.get('settings', 1, tx);
      if (settings) return settings;

      const defaults = { settingsId: 1, flag: EFlags.QCOCCITAN, strict: false };
      tx.create(this.store.doc('settings', 1), defaults);
      return defaults;
    });
  }

  async getFlag(): Promise<EFlags> {
    const settings = await this.store.get('settings', 1);
    if (!settings) throw new NotFoundException('Flagblem...');
    return settings.flag;
  }

  async updateFlag(settings: SettingsDto): Promise<void> {
    await this.update({ flag: settings.flag });
  }

  async updateStrict(settings: SettingsDto): Promise<void> {
    await this.update({ strict: settings.strict });
  }

  flags(settings: SettingsDocument): EFlags[] {
    if (settings.strict) return [settings.flag];
    if (settings.flag === EFlags.QUEBEC || settings.flag === EFlags.OCCITAN) {
      return [EFlags.QCOCCITAN, settings.flag];
    }
    return [EFlags.QCOCCITAN, EFlags.QUEBEC, EFlags.OCCITAN];
  }

  private async update(fields: Partial<SettingsDocument>): Promise<void> {
    await this.store.catalogTransaction(async tx => {
      if (await this.store.get('settings', 1, tx)) tx.update(this.store.doc('settings', 1), fields);
    });
  }
}
