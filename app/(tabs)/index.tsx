import { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  RefreshControl, TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { Colors } from '../../constants/colors';
import { Balance, Expense } from '../../types';

export default function DashboardScreen() {
  const { user } = useAuth();
  const [balances, setBalances] = useState<Balance[]>([]);
  const [recentExpenses, setRecentExpenses] = useState<Expense[]>([]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = useCallback(async () => {
    if (!user) return;
    try {
      // Get user's group
      const { data: memberData } = await supabase
        .from('group_members')
        .select('group_id')
        .eq('user_id', user.id)
        .single();

      if (!memberData) { setLoading(false); return; }
      setGroupId(memberData.group_id);

      // Get recent expenses
      const { data: expenses } = await supabase
        .from('expenses')
        .select('*, paid_by_profile:profiles!paid_by(id, full_name)')
        .eq('group_id', memberData.group_id)
        .order('date', { ascending: false })
        .limit(5);

      setRecentExpenses(expenses ?? []);

      // Get balances
      const { data: splits } = await supabase
        .from('expense_splits')
        .select('*, expense:expenses!inner(paid_by, group_id), profile:profiles!user_id(id, full_name)')
        .eq('expense.group_id', memberData.group_id);

      const balanceMap: Record<string, { full_name: string; amount: number }> = {};
      (splits ?? []).forEach((split: any) => {
        if (split.user_id === user.id) return; // skip own splits
        const otherId = split.expense.paid_by === user.id ? split.user_id : split.expense.paid_by;
        if (!balanceMap[otherId]) {
          balanceMap[otherId] = { full_name: split.profile?.full_name ?? 'Unknown', amount: 0 };
        }
        if (split.expense.paid_by === user.id && split.user_id !== user.id) {
          balanceMap[split.user_id].amount += split.amount_owed;
        } else if (split.user_id === user.id) {
          const payer = split.expense.paid_by;
          if (!balanceMap[payer]) balanceMap[payer] = { full_name: 'Unknown', amount: 0 };
          balanceMap[payer].amount -= split.amount_owed;
        }
      });

      setBalances(Object.entries(balanceMap).map(([user_id, v]) => ({ user_id, ...v })));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => { fetchData(); }, [fetchData]);
  const onRefresh = () => { setRefreshing(true); fetchData(); };

  const totalOwed = balances.filter(b => b.amount > 0).reduce((s, b) => s + b.amount, 0);
  const totalOwe = balances.filter(b => b.amount < 0).reduce((s, b) => s + Math.abs(b.amount), 0);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <Text style={styles.greeting}>Hello 👋</Text>

      {/* Balance Summary Cards */}
      <View style={styles.summaryRow}>
        <View style={[styles.summaryCard, { borderLeftColor: Colors.owed }]}>
          <Text style={styles.summaryLabel}>You are owed</Text>
          <Text style={[styles.summaryAmount, { color: Colors.owed }]}>
            ${totalOwed.toFixed(2)}
          </Text>
        </View>
        <View style={[styles.summaryCard, { borderLeftColor: Colors.owe }]}>
          <Text style={styles.summaryLabel}>You owe</Text>
          <Text style={[styles.summaryAmount, { color: Colors.owe }]}>
            ${totalOwe.toFixed(2)}
          </Text>
        </View>
      </View>

      {/* Balances per person */}
      {balances.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Balances</Text>
          {balances.map(b => (
            <View key={b.user_id} style={styles.balanceRow}>
              <Text style={styles.balanceName}>{b.full_name}</Text>
              <Text style={[styles.balanceAmount, { color: b.amount >= 0 ? Colors.owed : Colors.owe }]}>
                {b.amount >= 0 ? `owes you $${b.amount.toFixed(2)}` : `you owe $${Math.abs(b.amount).toFixed(2)}`}
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* Recent Expenses */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Expenses</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/history')}>
            <Text style={styles.seeAll}>See all</Text>
          </TouchableOpacity>
        </View>
        {recentExpenses.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>No expenses yet.</Text>
            <TouchableOpacity style={styles.addButton} onPress={() => router.push('/(tabs)/add-expense')}>
              <Text style={styles.addButtonText}>+ Add first expense</Text>
            </TouchableOpacity>
          </View>
        ) : (
          recentExpenses.map(exp => (
            <View key={exp.id} style={styles.expenseCard}>
              <View style={styles.expenseLeft}>
                <Text style={styles.expenseDesc}>{exp.description}</Text>
                <Text style={styles.expenseMeta}>
                  {exp.category} · {new Date(exp.date).toLocaleDateString()}
                </Text>
                <Text style={styles.expensePaidBy}>
                  Paid by {(exp as any).paid_by_profile?.full_name ?? 'Unknown'}
                </Text>
              </View>
              <Text style={styles.expenseAmount}>${Number(exp.amount).toFixed(2)}</Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 16, paddingBottom: 32 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  greeting: { fontSize: 22, fontWeight: '700', color: Colors.text, marginBottom: 16 },
  summaryRow: { flexDirection: 'row', gap: 12, marginBottom: 20 },
  summaryCard: {
    flex: 1, backgroundColor: Colors.surface, borderRadius: 12,
    padding: 14, borderLeftWidth: 4,
    shadowColor: '#000', shadowOpacity: 0.05, shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8, elevation: 2,
  },
  summaryLabel: { fontSize: 12, color: Colors.textSecondary, marginBottom: 4 },
  summaryAmount: { fontSize: 22, fontWeight: '800' },
  section: { marginBottom: 20 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: Colors.text, marginBottom: 10 },
  seeAll: { fontSize: 13, color: Colors.primary, fontWeight: '600' },
  balanceRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: 10, padding: 12, marginBottom: 8,
  },
  balanceName: { fontSize: 14, fontWeight: '600', color: Colors.text },
  balanceAmount: { fontSize: 13, fontWeight: '600' },
  expenseCard: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: 10, padding: 14, marginBottom: 8,
    shadowColor: '#000', shadowOpacity: 0.04, shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4, elevation: 1,
  },
  expenseLeft: { flex: 1 },
  expenseDesc: { fontSize: 15, fontWeight: '600', color: Colors.text },
  expenseMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  expensePaidBy: { fontSize: 12, color: Colors.textSecondary },
  expenseAmount: { fontSize: 16, fontWeight: '700', color: Colors.text },
  emptyState: { alignItems: 'center', paddingVertical: 24 },
  emptyText: { color: Colors.textSecondary, fontSize: 14, marginBottom: 12 },
  addButton: { backgroundColor: Colors.primary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  addButtonText: { color: '#fff', fontWeight: '600' },
});
