import React, { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Text from '@/components/Text/Text';
import { Button } from '@/components/Button/Button';
import { MethodPix } from '@/components/screen';

import { api } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';

import { colors } from '@/global/theme';

import { formatCurrency } from '@/utils/format';
import { handleError, handleSuccess } from '@/utils/handleError';

// Debito de devolucao de entrega (dez/2026): o remetente paga a volta do pacote
type Debt = {
  id: number;
  returnFee: number;
  returnedAt?: string;
  recipientName?: string;
  pixCode?: string | null;
  pixExpiresAt?: string | null;
};

const ReturnDebt = () => {
  const { top, bottom } = useSafeAreaInsets();
  const { user } = useAuth();
  const cards: any[] = (user as any)?.passenger?.cards || [];
  const card = cards.find(item => item?.isMain) || cards[0];

  const [debts, setDebts] = useState<Debt[] | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [pix, setPix] = useState<{ id: number; code: string } | null>(null);
  const waitingPix = useRef(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<Debt[]>('/delivery/return-debts');
      const list = Array.isArray(data) ? data : [];
      setDebts(list);
      if (waitingPix.current && list.length === 0) {
        waitingPix.current = false;
        setPix(null);
        handleSuccess('PIX recebido. Você já pode fazer novos pedidos.');
      }
      return list;
    } catch (err) {
      setDebts(prev => prev || []);
      return null;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(load, 8000);
      return () => clearInterval(timer);
    }, [load]),
  );

  const debt = debts?.[0];
  const total = (debts || []).reduce((sum, d) => sum + (Number(d.returnFee) || 0), 0);

  const savedPix =
    debt?.pixCode && debt?.pixExpiresAt && new Date(debt.pixExpiresAt).getTime() > Date.now()
      ? debt.pixCode
      : null;
  const pixCode = pix && debt && pix.id === debt.id ? pix.code : savedPix;

  const payCard = () => {
    if (!debt || !card?.id) return;
    Alert.alert(
      'Pagar com cartão',
      `Confirma o pagamento de ${formatCurrency(debt.returnFee)} no seu cartão principal?`,
      [
        { text: 'Voltar', style: 'cancel' },
        {
          text: 'Pagar',
          onPress: async () => {
            try {
              setIsBusy(true);
              await api.post(`/delivery/${debt.id}/pay-return`, {
                paymentMethod: 1,
                card: { id: card.id },
              });
              handleSuccess('Pagamento aprovado.');
              const list = await load();
              if (list && list.length === 0) router.back();
            } catch (err) {
              handleError(err);
            } finally {
              setIsBusy(false);
            }
          },
        },
      ],
    );
  };

  const payPix = async () => {
    if (!debt) return;
    try {
      setIsBusy(true);
      const { data } = await api.post(`/delivery/${debt.id}/pay-return`, { paymentMethod: 2 });
      if (data?.pixCode) {
        setPix({ id: debt.id, code: data.pixCode });
        waitingPix.current = true;
      }
    } catch (err) {
      handleError(err);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: top + 16, paddingBottom: bottom + 32 }]}
    >
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Text size={16} color={colors.secondary_100}>
          {'‹ Voltar'}
        </Text>
      </Pressable>

      <Text size={22} fontWeight={700} color={colors.secondary_100}>
        Devolução pendente
      </Text>

      {debts === null ? (
        <ActivityIndicator size={28} color={colors.primary_100} />
      ) : !debt ? (
        <>
          <Text size={15} color={colors.secondary_100}>
            Você não tem nenhuma devolução pendente. Já pode fazer novos pedidos.
          </Text>
          <Button onPress={() => router.back()}>Voltar</Button>
        </>
      ) : (
        <>
          <View style={styles.box}>
            <Text size={15} color={colors.secondary_100}>
              {`O pacote para ${debt.recipientName || 'o destinatário'} voltou para você porque ninguém recebeu no endereço de entrega.`}
            </Text>
            <Text size={15} color={colors.secondary_100}>
              A volta custa o mesmo valor da ida. Pague para fazer novos pedidos.
            </Text>
            <Text size={28} fontWeight={700} color={colors.secondary_100} style={styles.value}>
              {formatCurrency(debt.returnFee)}
            </Text>
            {debts.length > 1 && (
              <Text size={13} color={colors.secondary_100}>
                {`Você tem ${debts.length} devoluções pendentes, total de ${formatCurrency(total)}. Pague uma de cada vez.`}
              </Text>
            )}
          </View>

          {isBusy ? (
            <ActivityIndicator size={28} color={colors.primary_100} />
          ) : pixCode ? (
            <>
              <MethodPix pixCode={pixCode} />
              <Text size={14} color={colors.secondary_100} style={styles.center}>
                Assim que o PIX for pago, esta tela se atualiza sozinha.
              </Text>
            </>
          ) : (
            <>
              {card?.id ? (
                <Button onPress={payCard}>Pagar com cartão principal</Button>
              ) : (
                <Text size={14} color={colors.secondary_100}>
                  Você não tem cartão cadastrado. Pague com PIX.
                </Text>
              )}
              <Button outline onPress={payPix}>
                Pagar com PIX
              </Button>
            </>
          )}
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.neutro_00,
  },
  content: {
    paddingHorizontal: 20,
    gap: 18,
  },
  back: {
    paddingVertical: 6,
  },
  box: {
    gap: 10,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary_100,
  },
  value: {
    textAlign: 'center',
  },
  center: {
    textAlign: 'center',
  },
});

export default ReturnDebt;
