"""Bind optional menu decisions to one specific conversation wait."""
from alembic import op

revision = "015_choice_intent"
down_revision = "014_action_registry"


def upgrade():
    op.execute("""ALTER TABLE ai_decisions
        ADD COLUMN choice_run_id uuid,
        ADD COLUMN choice_revision integer,
        ADD COLUMN selected_option text,
        ADD CONSTRAINT ai_decision_kind CHECK (
            (choice_run_id IS NULL AND choice_revision IS NULL AND selected_option IS NULL)
            OR (choice_run_id IS NOT NULL AND choice_revision IS NOT NULL AND selected IS NULL)
        )""")


def downgrade():
    op.execute("""ALTER TABLE ai_decisions DROP CONSTRAINT ai_decision_kind,
        DROP COLUMN selected_option, DROP COLUMN choice_revision, DROP COLUMN choice_run_id""")
