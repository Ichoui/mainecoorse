import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EFlags } from '@shared-interfaces/flags';
import { ItemType } from '@shared-interfaces/items';
import { ArticleDocument } from '../firestore/firestore.documents';
import { FirestoreStore } from '../firestore/firestore.store';
import { RecetteArticleService } from '../recette-article/recette-article.service';
import { SettingsService } from '../settings/settings.service';
import { ArticlesCreateDto, ArticlesUpdateDto } from './articles.dto';

@Injectable()
export class ArticlesService {
  constructor(
    private readonly store: FirestoreStore,
    private readonly settings: SettingsService,
    private readonly recipeArticles: RecetteArticleService,
  ) {}

  async getArticles(params?: { flag: EFlags }): Promise<ArticleDocument[]> {
    const settings = await this.settings.generalSettings();
    const flags = params?.flag === EFlags.QCOCCITAN
      ? [EFlags.QCOCCITAN, EFlags.QUEBEC, EFlags.OCCITAN]
      : params?.flag ? [params.flag] : this.settings.flags(settings);
    const articles = await this.store.find('articles', 'flag', 'in', flags);
    return articles.sort((a, b) => a.id - b.id);
  }

  async postArticle(input: ArticlesCreateDto): Promise<void> {
    const { label, description = null, flag, url = null, tags, approved = null } = input;
    await this.store.catalogTransaction(async tx => {
      const [id] = await this.store.allocate(tx, [{ collection: 'articles', requestedId: input.id ?? undefined }]);
      tx.create(this.store.doc('articles', id), {
        id, label, description, flag, url, tags, approved, itemType: ItemType.ARTICLE,
      });
    });
  }

  async putArticle(id: number, input: ArticlesUpdateDto): Promise<void> {
    await this.store.catalogTransaction(async tx => {
      if (!await this.store.get('articles', id, tx)) throw new NotFoundException("Impossible d'éditer l'article");
      const { label, description, itemType, flag, url, tags, approved } = input;
      tx.update(this.store.doc('articles', id), { label, description, itemType, flag, url, tags, approved });
    });
  }

  async removeArticle(id: number): Promise<void> {
    await this.store.catalogTransaction(async tx => {
      if (!await this.store.get('articles', id, tx)) throw new NotFoundException("Impossible de supprimer l'article");

      const articleId = Number(id);
      const [divers, days, courses, recipes] = await Promise.all([
        this.store.find('divers', 'articleId', '==', articleId, tx),
        this.store.find('days', 'articleId', '==', articleId, tx),
        this.store.find('courses', 'articleId', '==', articleId, tx),
        this.recipeArticles.describeReferences(articleId, tx),
      ]);
      const uses = [
        divers.length && 'calendrier (divers)',
        days.length && 'calendrier (jours)',
        courses.length && 'courses',
        recipes,
      ].filter(Boolean);
      if (uses.length) throw new ForbiddenException(`Article utilisé dans ${uses.join(', ')}`);
      tx.delete(this.store.doc('articles', id));
    });
  }
}
