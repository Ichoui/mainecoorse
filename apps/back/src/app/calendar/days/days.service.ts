import { Injectable, NotFoundException } from '@nestjs/common';
import { SkeletonDays } from '@shared-interfaces/days';
import { CalendarDayView } from '../../firestore/firestore.documents';
import { FirestoreStore } from '../../firestore/firestore.store';
import { CalendarItemsService } from '../calendar-items.service';
import { DaysDto } from './days.dto';

@Injectable()
export class DaysService {
  constructor(
    private readonly store: FirestoreStore,
    private readonly calendar: CalendarItemsService,
  ) {}

  async getCalendarDays(): Promise<CalendarDayView[]> {
    const items = await this.calendar.project(await this.store.list('days'));
    items.sort((a, b) => a.id - b.id);
    return SkeletonDays.map(({ slug }) => ({ slug, items: items.filter(item => item.slug === slug) }));
  }

  async putCalendarDay(input: DaysDto): Promise<CalendarDayView[]> {
    await this.store.transaction(async tx => {
      const reference = await this.calendar.reference(input.itemId, input.type, tx);
      const [id] = await this.store.allocate(tx, [{ collection: 'days' }]);
      tx.create(this.store.doc('days', id), { id, slug: input.slug, ...reference });
    });
    return this.getCalendarDays();
  }

  async deleteCalendarDay(id: number): Promise<void> {
    await this.store.transaction(async tx => {
      if (!await this.store.get('days', id, tx)) throw new NotFoundException('Problème de supression dans les jours');
      tx.delete(this.store.doc('days', id));
    });
  }
}
