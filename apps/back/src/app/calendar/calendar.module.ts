import { Module } from '@nestjs/common';
import { DiversService } from './divers/divers.service';
import { CalendarController } from './calendar.controller';
import { DaysService } from './days/days.service';
import { RecetteArticleModule } from '../recette-article/recette-article.module';
import { CalendarItemsService } from './calendar-items.service';

@Module({
  imports: [RecetteArticleModule],
  controllers: [CalendarController],
  providers: [DiversService, DaysService, CalendarItemsService],
  exports: [DiversService, DaysService],
})
export class CalendarModule {}
