export type Profile = {
  id: string;
  email: string;
  full_name: string;
  avatar_url?: string;
  created_at: string;
};

export type Group = {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
};

export type GroupMember = {
  id: string;
  group_id: string;
  user_id: string;
  profile?: Profile;
};

export type Expense = {
  id: string;
  group_id: string;
  paid_by: string;
  amount: number;
  description: string;
  category: ExpenseCategory;
  bill_image_url?: string;
  date: string;
  created_at: string;
  paid_by_profile?: Profile;
  splits?: ExpenseSplit[];
};

export type ExpenseSplit = {
  id: string;
  expense_id: string;
  user_id: string;
  amount_owed: number;
  profile?: Profile;
};

export type Settlement = {
  id: string;
  group_id: string;
  from_user: string;
  to_user: string;
  amount: number;
  note?: string;
  created_at: string;
};

export type Balance = {
  user_id: string;
  full_name: string;
  amount: number; // positive = they owe you, negative = you owe them
};

export type ExpenseCategory =
  | 'groceries'
  | 'rent'
  | 'utilities'
  | 'dining'
  | 'transport'
  | 'entertainment'
  | 'other';

export const CATEGORIES: { label: string; value: ExpenseCategory; icon: string }[] = [
  { label: 'Groceries', value: 'groceries', icon: '🛒' },
  { label: 'Rent', value: 'rent', icon: '🏠' },
  { label: 'Utilities', value: 'utilities', icon: '💡' },
  { label: 'Dining', value: 'dining', icon: '🍽️' },
  { label: 'Transport', value: 'transport', icon: '🚗' },
  { label: 'Entertainment', value: 'entertainment', icon: '🎬' },
  { label: 'Other', value: 'other', icon: '📦' },
];
