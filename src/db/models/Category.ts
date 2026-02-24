import { Model } from '@nozbe/watermelondb'
import { field, text } from '@nozbe/watermelondb/decorators'

export default class Category extends Model {
  static table = 'categories'

  @field('server_id') serverId!: string
  @text('name') name!: string
  @field('parent_id') parentId!: string | null
  @field('categorizable_type') categorizableType!: string | null
}
