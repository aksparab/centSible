import { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  RefreshControl, ActivityIndicator, Alert,
} from 'react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { Colors } from '../../constants/colors';
import { Balance } from '../../types';

export default function SettleScreen() {
  const { user } = useAuth();
  const [balances, setBalances] = useState<Balance[]>([]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [settling, setSettling] = useState<string | null>(null);

  const fetchBalances = useCallback(async () => {
    if (!user) return;
    const { data: memberData } = await supabase
      .from('group_members').select('group_id').eq('user_id', user.id).single();
    if (!memberData) { setLoading(false); return; }
    setGroupId(memberData.group_id);

    const { data: splits } = await supabase
      .from('expense_splits')
      .select('*, expense:expenses!inner(paid_by, group_id), profile:profiles!user_id(id, full_name)')
      .eq('expense.group_id', memberData.group_id);

    const { data: settlements } = await supabase
      .from('settlements')
      .select('*')
      .eq('group_id', memberData.group_id);

    // Build balance map
    const balanceMap: Record<string, { full_name: string; amount: number }> = {};

    (splits ?? []).forEach((split: any) => {
      if (split.expense.paid_by === user.id && split.user_id !== user.id) {
        if (!balanceMap[split.user_id]) balanceMap[split.user_id] = { full_name: split.profile?.full_name ?? 'Unknown', amount: 0 };
        balanceMap[split.user_id].amount += split.amount_owed;
      } else if (split.user_id === user.id && split.expense.paid_by !== user.id) {
        const payer = split.expense.paid_by;
        if (!balanceMap[payer]) balanceMap[payer] = { full_name: 'Unknown', amount: 0 };
        balanceMap[payer].amount -= split.amount_owed;
      }
    });

    // Subtract settlements
    (settlements ?? []).forEach((s: any) => {
      if (s.from_user === user.id && balanceMap[s.to_user]) {
        balanceMap[s.to_user].amount += s.amount;
      } else if (s.to_user === user.id && balanceMap[s.from_user]) {
        balanceMap[s.from_user].amount -= s.amount;
      }
    });

    setBalances(Object.entries(balanceMap).map(([uid, v]) => ({ user_id: uid, ...v })).filter(b => Math.abs(b.amount) > 0.01));
    setLoading(false);
    setRefreshing(false);
  }, [user]);

  useEffect(() => { fetchBalances(); }, [fetchBalances]);
  const onRefresh = () => { setRefreshing(true); fetchBalances(); };

  const handleSettle = async (balance: Balance) => {
    if (!user || !groupId) return;
    const isOwed = balance.amount > 0;
    const name = balance.full_name;
    const amt = Math.abs(balance.amount).toFixed(2);

    Alert.alert(
      'Record Settlement',
      isOwed
        ? `Mark that ${name} has paid you $${amt}?`
        : `Mark that you have paid ${name} $${amt}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            setSettling(balance.user_id);
            const { error } = await supabase.from('settlements').insert({
              group_id: groupId,
              from_user: isOwed ? balance.user_id : user.id,
              to_user: isOwed ? user.id : balance.user_id,
              amount: Math.abs(balance.amount),
            });
            setSettling(null);
            if (error) {
              Alert.alert('Error', error.message);
            } else {
              Alert.alert('Done!', 'Settlement recorded.');
              fetchBalances();
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Colors.primary} /></View>;
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={balances}
        keyExtractor={item => item.user_id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListHeaderComponent={
          <Text style={styles.header}>
            {balances.length === 0 ? '🎉 All settled up!' : 'Outstanding balances'}
          </Text>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>All even!</Text>
            <Text style={styles.emptyText}>No outstanding balances with your housemates.</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardLeft}>
              <Text style={styles.name}>{item.full_name}</Text>
              <Text style={[styles.status, { color: item.amount > 0 ? Colors.owed : Colors.owe }]}>
                {item.amount > 0
                  ? `Owes you $${item.amount.toFixed(2)}`
                  : `You owe $${Math.abs(item.amount).toFixed(2)}`}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.settleButton, settling === item.user_id && styles.settleDisabled]}
              onPress={() => handleSettle(item)}
              disabled={settling === item.user_id}
            >
              {settling === item.user_id
                ? <ActivityIndicator size="small" color="#fff" />
                : <Text style={styles.settleText}>Settle Up</Text>}
            </TouchableOpacity>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  list: { padding: 16, paddingBottom: 32 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { fontSize: 16, fontWeight: '700', color: Colors.text, marginBottom: 16 },
  card: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: 12, padding: 16, marginBottom: 10,
    shadowColor: '#000', shadowOpacity: 0.04, shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4, elevation: 1,
  },
  cardLeft: { flex: 1 },
  name: { fontSize: 15, fontWeight: '600', color: Colors.text },
  status: { fontSize: 13, marginTop: 2, fontWeight: '500' },
  settleButton: {
    backgroundColor: Colors.primary, borderRadius: 8,
    paddingHorizontal: 16, paddingVertical: 10,
  },
  settleDisabled: { opacity: 0.6 },
  settleText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  empty: { alignItems: 'center', paddingVertical: 48 },
  emptyTitle: { fontSize: 22, fontWeight: '800', color: Colors.text, marginBottom: 8 },
  emptyText: { fontSize: 14, color: Colors.textSecondary, textAlign: 'center' },
});
