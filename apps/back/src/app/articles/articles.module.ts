import { Module } from '@nestjs/common';
import { ArticlesService } from './articles.service';
import { ArticlesController } from './articles.controller';
import { RecetteArticleModule } from '../recette-article/recette-article.module';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [RecetteArticleModule, SettingsModule],
  controllers: [ArticlesController],
  providers: [ArticlesService],
  exports: [ArticlesService],
})
export class ArticlesModule {}
