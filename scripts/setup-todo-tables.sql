-- Todo 보드 및 카드 테이블 생성 스크립트

-- 1. todo_boards 테이블 생성
CREATE TABLE IF NOT EXISTS todo_boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  background_type VARCHAR(20) NOT NULL DEFAULT 'color',
  background_value TEXT NOT NULL DEFAULT '#101204',
  custom_columns JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. todo_cards 테이블 생성
CREATE TABLE IF NOT EXISTS todo_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID NOT NULL REFERENCES todo_boards(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'todo',
  position INTEGER NOT NULL DEFAULT 0,
  cover_image TEXT,
  attachments JSONB DEFAULT '[]'::jsonb,
  labels JSONB DEFAULT '[]'::jsonb,
  checklist JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. 인덱스 생성 (성능 향상)
CREATE INDEX IF NOT EXISTS idx_todo_boards_user_id ON todo_boards(user_id);
CREATE INDEX IF NOT EXISTS idx_todo_cards_board_id ON todo_cards(board_id);
CREATE INDEX IF NOT EXISTS idx_todo_cards_status ON todo_cards(status);
CREATE INDEX IF NOT EXISTS idx_todo_cards_position ON todo_cards(position);

-- 4. RLS (Row Level Security) 정책 설정
ALTER TABLE todo_boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_cards ENABLE ROW LEVEL SECURITY;

-- todo_boards 정책: 사용자는 자신의 보드만 조회/수정 가능
CREATE POLICY "Users can view their own boards"
  ON todo_boards FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own boards"
  ON todo_boards FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own boards"
  ON todo_boards FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own boards"
  ON todo_boards FOR DELETE
  USING (auth.uid() = user_id);

-- todo_cards 정책: 사용자는 자신의 보드의 카드만 조회/수정 가능
CREATE POLICY "Users can view cards in their boards"
  ON todo_cards FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM todo_boards
      WHERE todo_boards.id = todo_cards.board_id
      AND todo_boards.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can create cards in their boards"
  ON todo_cards FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM todo_boards
      WHERE todo_boards.id = todo_cards.board_id
      AND todo_boards.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update cards in their boards"
  ON todo_cards FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM todo_boards
      WHERE todo_boards.id = todo_cards.board_id
      AND todo_boards.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete cards in their boards"
  ON todo_cards FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM todo_boards
      WHERE todo_boards.id = todo_cards.board_id
      AND todo_boards.user_id = auth.uid()
    )
  );

-- 5. updated_at 자동 업데이트 트리거 함수
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 트리거 생성
CREATE TRIGGER update_todo_boards_updated_at
  BEFORE UPDATE ON todo_boards
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_todo_cards_updated_at
  BEFORE UPDATE ON todo_cards
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
