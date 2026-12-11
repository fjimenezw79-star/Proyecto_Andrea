"""etapa 8: promociones, cumpleaños de clientes, canje de puntos

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-11 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0006'
down_revision: Union[str, Sequence[str], None] = '0005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('promotions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=80), nullable=False),
    sa.Column('kind', sa.String(length=12), nullable=False),
    sa.Column('percent', sa.Integer(), nullable=True),
    sa.Column('scope', sa.String(length=10), nullable=False),
    sa.Column('category_id', sa.Integer(), nullable=True),
    sa.Column('product_id', sa.Integer(), nullable=True),
    sa.Column('starts_on', sa.Date(), nullable=False),
    sa.Column('ends_on', sa.Date(), nullable=False),
    sa.Column('weekdays', sa.Integer(), nullable=False),
    sa.Column('active', sa.Boolean(), nullable=False),
    sa.Column('no_returns', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.CheckConstraint("kind IN ('percent','two_for_one')", name='ck_promo_kind'),
    sa.CheckConstraint("scope IN ('all','category','product')", name='ck_promo_scope'),
    sa.CheckConstraint('ends_on >= starts_on', name='ck_promo_dates'),
    sa.ForeignKeyConstraint(['category_id'], ['categories.id'], ),
    sa.ForeignKeyConstraint(['product_id'], ['products.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('clients') as b:
        b.add_column(sa.Column('birth_day', sa.Integer(), nullable=True))
        b.add_column(sa.Column('birth_month', sa.Integer(), nullable=True))
        b.add_column(sa.Column('birth_year', sa.Integer(), nullable=True))
        b.add_column(sa.Column('marketing_ok', sa.Boolean(), nullable=False, server_default=sa.true()))
        b.add_column(sa.Column('last_birthday_greet', sa.Integer(), nullable=True))
    with op.batch_alter_table('sales') as b:
        b.add_column(sa.Column('points_redeemed', sa.Integer(), nullable=False, server_default='0'))
        b.add_column(sa.Column('points_discount_cents', sa.Integer(), nullable=False, server_default='0'))
        b.add_column(sa.Column('points_value_cents', sa.Integer(), nullable=False, server_default='0'))
    with op.batch_alter_table('sale_items') as b:
        b.add_column(sa.Column('promotion_id', sa.Integer(), sa.ForeignKey('promotions.id', name='fk_sale_items_promotion'), nullable=True))
        b.add_column(sa.Column('promo_discount_cents', sa.Integer(), nullable=False, server_default='0'))


def downgrade() -> None:
    with op.batch_alter_table('sale_items') as b:
        b.drop_column('promo_discount_cents')
        b.drop_column('promotion_id')
    with op.batch_alter_table('sales') as b:
        b.drop_column('points_value_cents')
        b.drop_column('points_discount_cents')
        b.drop_column('points_redeemed')
    with op.batch_alter_table('clients') as b:
        b.drop_column('last_birthday_greet')
        b.drop_column('marketing_ok')
        b.drop_column('birth_year')
        b.drop_column('birth_month')
        b.drop_column('birth_day')
    op.drop_table('promotions')
