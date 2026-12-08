import { EFlags } from '@shared-interfaces/flags';
import { EDays, ItemType, Tags } from '@shared-interfaces/items';

export type ArticleDocument = {
  id: number;
  label: string;
  description: string | null;
  itemType: ItemType;
  flag: EFlags | null;
  url: string | null;
  tags: string[] | Tags[];
  approved: boolean | null;
};

export type RecetteDocument = ArticleDocument & {
  link: string | null;
  complements: string | null;
  articlesList: number[] | null;
};

export type RecetteArticleDocument = {
  id: number;
  articleId: number;
  recetteId: number;
  quantity: number;
};

export type CalendarDocument = {
  id: number;
  articleId: number | null;
  recetteId: number | null;
};

export type DayDocument = CalendarDocument & { slug: EDays };
export type CourseDocument = { id: number; articleId: number; quantity: number; purchased: boolean };
export type NoteDocument = { oneId: number; notes: string };
export type SettingsDocument = { settingsId: number; flag: EFlags; strict: boolean | null };

export type IngredientView = Pick<ArticleDocument, 'id' | 'label' | 'url'> & { quantity: number };
export type RecetteView = Omit<RecetteDocument, 'articlesList'> & { articlesList: IngredientView[] };
export type CourseView = IngredientView & Pick<ArticleDocument, 'tags'> & { purchased: boolean };
export type CalendarArticleView = Omit<ArticleDocument, 'approved' | 'flag'> & { flag?: ArticleDocument['flag'] };
export type CalendarItem = (RecetteView | CalendarArticleView) & { tableIdentifier: number; slug?: EDays };
export type CalendarDayView = { slug: EDays; items: CalendarItem[] };

export type FirestoreDocuments = {
  articles: ArticleDocument;
  recettes: RecetteDocument;
  recetteArticle: RecetteArticleDocument;
  days: DayDocument;
  divers: CalendarDocument;
  courses: CourseDocument;
  notes: NoteDocument;
  settings: SettingsDocument;
  _courseOrder: { ids: number[] };
  _recipeOrder: { catalog?: number[]; calendar?: number[] };
  _sequences: { next: number };
};
