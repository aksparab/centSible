import { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  RefreshControl, ActivityIndicator, Modal, Image,
} from 'react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { Colors } from '../../constants/colors';
import { Expense, CATEGORIES } from '../../types';

export default function HistoryScreen() {
  const { user } = useAuth();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);

  const fetchExpenses = useCallback(async () => {
    if (!user) return;
    const { data: memberData } = await supabase
      .from('group_members').select('group_id').eq('user_id', user.id).single();
    if (!memberData) { setLoading(false); return; }
    setGroupId(memberData.group_id);

    const { data } = await supabase
      .from('expenses')
      .select('*, paid_by_profile:profiles!paid_by(id, full_name), splits:expense_splits(*, profile:profiles!user_id(id, full_name))')
      .eq('group_id', memberData.group_id)
      .order('date', { ascending: false });

    setExpenses(data ?? []);
    setLoading(false);
    setRefreshing(false);
  }, [user]);

  useEffect(() => { fetchExpenses(); }, [fetchExpenses]);
  const onRefresh = () => { setRefreshing(true); fetchExpenses(); };

  const getCategoryIcon = (cat: string) => CATEGORIES.find(c => c.value === cat)?.icon ?? '📦';

  const renderItem = ({ item }: { item: Expense }) => (
    <TouchableOpacity style={styles.card} onPress={() => setSelectedExpense(item)}>
      <View style={styles.cardLeft}>
        <Text style={styles.categoryIcon}>{getCategoryIcon(item.category)}</Text>
      </View>
      <View style={styles.cardMiddle}>
        <Text style={styles.desc}>{item.description}</Text>
        <Text style={styles.meta}>
          {(item as any).paid_by_profile?.full_name ?? 'Unknown'} · {new Date(item.date).toLocaleDateString()}
        </Text>
        <Text style={styles.category}>{item.category}</Text>
      </View>
      <View style={styles.cardRight}>
        <Text style={styles.amount}>${Number(item.amount).toFixed(2)}</Text>
        {item.bill_image_url && <Text style={styles.hasImage}>🧾</Text>}
      </View>
    </TouchableOpacity>
  );

  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Colors.primary} /></View>;
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={expenses}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No expenses recorded yet.</Text>
          </View>
        }
      />

      {/* Detail Modal */}
      <Modal visible={!!selectedExpense} transparent animationType="slide" onRequestClose={() => setSelectedExpense(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <TouchableOpacity style={styles.modalClose} onPress={() => setSelectedExpense(null)}>
              <Text style={styles.modalCloseText}>✕</Text>
            </TouchableOpacity>
            {selectedExpense && (
              <>
                <Text style={styles.modalTitle}>{selectedExpense.description}</Text>
                <Text style={styles.modalAmount}>${Number(selectedExpense.amount).toFixed(2)}</Text>
                <Text style={styles.modalMeta}>Paid by: {(selectedExpense as any).paid_by_profile?.full_name}</Text>
                <Text style={styles.modalMeta}>Date: {new Date(selectedExpense.date).toLocaleDateString()}</Text>
                <Text style={styles.modalMeta}>Category: {selectedExpense.category}</Text>

                {selectedExpense.splits && selectedExpense.splits.length > 0 && (
                  <>
                    <Text style={styles.modalSubTitle}>Split Details</Text>
                    {(selectedExpense.splits as any[]).map(s => (
                      <Text key={s.id} style={styles.splitRow}>
                        {s.profile?.full_name ?? 'Unknown'}: ${Number(s.amount_owed).toFixed(2)}
                      </Text>
                    ))}
                  </>
                )}

                {selectedExpense.bill_image_url && (
                  <>
                    <Text style={styles.modalSubTitle}>Bill Image</Text>
                    <Image source={{ uri: selectedExpense.bill_image_url }} style={styles.billImage} />
                  </>
                )}
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  list: { padding: 16, paddingBottom: 32 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: {
    flexDirection: 'row', backgroundColor: Colors.surface,
    borderRadius: 12, padding: 14, marginBottom: 10,
    shadowColor: '#000', shadowOpacity: 0.04, shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4, elevation: 1, alignItems: 'center',
  },
  cardLeft: { marginRight: 12 },
  categoryIcon: { fontSize: 24 },
  cardMiddle: { flex: 1 },
  desc: { fontSize: 15, fontWeight: '600', color: Colors.text },
  meta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  category: { fontSize: 11, color: Colors.textSecondary, textTransform: 'capitalize', marginTop: 1 },
  cardRight: { alignItems: 'flex-end' },
  amount: { fontSize: 16, fontWeight: '700', color: Colors.text },
  hasImage: { fontSize: 14, marginTop: 2 },
  empty: { alignItems: 'center', paddingVertical: 40 },
  emptyText: { color: Colors.textSecondary, fontSize: 15 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: Colors.surface, borderTopLeftRadius: 20,
    borderTopRightRadius: 20, padding: 24, maxHeight: '80%',
  },
  modalClose: { alignSelf: 'flex-end', marginBottom: 8 },
  modalCloseText: { fontSize: 18, color: Colors.textSecondary },
  modalTitle: { fontSize: 20, fontWeight: '700', color: Colors.text, marginBottom: 4 },
  modalAmount: { fontSize: 28, fontWeight: '800', color: Colors.primary, marginBottom: 12 },
  modalMeta: { fontSize: 14, color: Colors.textSecondary, marginBottom: 4 },
  modalSubTitle: { fontSize: 15, fontWeight: '700', color: Colors.text, marginTop: 16, marginBottom: 8 },
  splitRow: { fontSize: 14, color: Colors.text, marginBottom: 4 },
  billImage: { width: '100%', height: 200, borderRadius: 10, resizeMode: 'cover', marginTop: 4 },
});
