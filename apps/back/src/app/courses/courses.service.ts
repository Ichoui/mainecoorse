import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { CourseDocument, CourseView } from '../firestore/firestore.documents';
import { FirestoreStore } from '../firestore/firestore.store';
import { CoursesPostDto, CoursesPurchasedDto, CoursesQuantityDto } from './courses.dto';

@Injectable()
export class CoursesService {
  constructor(private readonly store: FirestoreStore) {}

  async getCourses(): Promise<CourseView[]> {
    const [courses, order] = await Promise.all([
      this.store.list('courses'),
      this.store.get('_courseOrder', 1),
    ]);
    const articles = await this.store.getMany('articles', courses.map(item => item.articleId));
    const positions = new Map(order?.ids.map((id, index) => [id, index]));
    courses.sort((a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity) || a.id - b.id);
    return courses.flatMap(item => {
      const article = articles.get(item.articleId);
      if (!article) return [];
      const { id, label, tags, url } = article;
      return [{ id, label, tags, url, quantity: item.quantity, purchased: item.purchased }];
    });
  }

  async upsertArticles(input: CoursesPostDto): Promise<void> {
    const increases = new Map<number, number>();
    for (const line of input.articles) {
      const id = Number(line.id);
      increases.set(id, (increases.get(id) ?? 0) + line.quantity);
    }
    const ids = [...increases.keys()];
    if (!ids.length) return;

    await this.store.transaction(async tx => {
      const articles = await this.store.getMany('articles', ids, tx);
      if (articles.size !== ids.length) throw new BadRequestException('Article introuvable dans les courses');

      const matches = await Promise.all(ids.map(id => this.store.find('courses', 'articleId', '==', id, tx)));
      const existing = matches.map(rows => rows.sort((a, b) => a.id - b.id)[0]);
      const count = existing.filter(row => !row).length;
      const [first] = await this.store.allocate(tx, [{ collection: 'courses', count }]);
      let nextId = first;
      ids.forEach((articleId, index) => {
        const quantity = increases.get(articleId) ?? 0;
        const line = existing[index];
        if (line) {
          tx.update(this.store.doc('courses', line.id), { quantity: line.quantity + quantity });
        } else {
          const id = nextId++;
          tx.create(this.store.doc('courses', id), { id, articleId, quantity, purchased: false });
        }
      });
    });
  }

  async updateQuantity(id: number, body: CoursesQuantityDto): Promise<void> {
    await this.update(id, { quantity: body.quantity });
  }

  async updatePurchasedStatus(id: number, body: CoursesPurchasedDto): Promise<void> {
    await this.update(id, { purchased: body.purchased });
  }

  private async update(id: number, fields: Partial<CourseDocument>): Promise<void> {
    await this.store.transaction(async tx => {
      const matches = await this.store.find('courses', 'articleId', '==', Number(id), tx);
      const item = matches.sort((a, b) => a.id - b.id)[0];
      if (!item) throw new NotFoundException("Article introuvable dans les courses");
      tx.update(this.store.doc('courses', item.id), fields);
    });
  }

  async removeArticles(): Promise<CourseView[]> {
    await this.store.transaction(async tx => {
      const purchased = await this.store.find('courses', 'purchased', '==', true, tx);
      if (!purchased.length) throw new HttpException({ warning: 'Rien à purger ici maggle...' }, HttpStatus.I_AM_A_TEAPOT);
      for (const item of purchased) tx.delete(this.store.doc('courses', item.id));
    });
    return this.getCourses();
  }
}
