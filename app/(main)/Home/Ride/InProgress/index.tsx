import React, { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format } from 'date-fns';

import Text from '@/components/Text/Text';
import { Counter } from '@/components/screen';
import { Divider } from '@/components/Divider/Divider';
import { GroupText } from '@/components/GroupText/GroupText';
import { DriverCard } from '@/components/DriverCard/DriverCard';
import { GlobalContainer } from '@/components/Container/Container';

import { useRide } from '@/context/useRide';
import { api } from '@/services/api';

import { colors } from '@/global/theme';

import { formatCurrency, formatPaymentMethod } from '@/utils/format';
import { IconComponent } from '@/components/Icon/Icon';

const errorMessage = (error: any) =>
  error?.response?.data?.error?.message ||
  error?.message ||
  'Não foi possível registrar sua escolha. Tente de novo.';

const InProgress = () => {
  const { top } = useSafeAreaInsets();

  const { ride, handleFindRide } = useRide();
  const trip: any = ride;
  const isDelivery = String(trip?.deliveryType) === 'delivery';
  const deliveryStage = String(trip?.deliveryStage || '');
  const absentDecision = String(trip?.absentDecision || '');
  const [isSending, setIsSending] = useState(false);

  const waitingDecision =
    isDelivery && deliveryStage === 'destinatarioAusente' && !absentDecision;

  useFocusEffect(
    useCallback(() => {
      // Enquanto espera a decisao do remetente, atualiza mais rapido
      const interval = setInterval(() => {
        handleFindRide();
      }, waitingDecision ? 5000 : 15000);

      return () => clearInterval(interval);
    }, [waitingDecision]),
  );

  const sendDecision = async (decision: 'deixarComTerceiro' | 'devolver') => {
    if (isSending) return;
    try {
      setIsSending(true);
      await api.post(`delivery/${trip?.id}/decision`, { decision });
      await handleFindRide();
    } catch (error) {
      Alert.alert('Entrega', errorMessage(error));
      handleFindRide();
    } finally {
      setIsSending(false);
    }
  };

  const askReturn = () => {
    Alert.alert(
      'Devolver o pacote',
      `O motorista vai trazer o pacote de volta ao endereço de coleta. A volta custa ${formatCurrency(trip?.totalValue || 0)}, o mesmo valor da ida.`,
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Devolver', onPress: () => sendDecision('devolver') },
      ],
    );
  };

  const headerText = !isDelivery
    ? 'Você está a caminho do seu destino'
    : waitingDecision
    ? 'Destinatário ausente: escolha o que fazer'
    : deliveryStage === 'destinatarioAusente' && absentDecision === 'deixarComTerceiro'
    ? 'O motorista vai deixar com vizinho ou portaria'
    : deliveryStage === 'destinatarioAusente' || deliveryStage === 'devolvendo'
    ? 'Destinatário ausente: o pacote está voltando'
    : 'Seu pacote está a caminho do destino';

  const renderDeliveryBox = () => {
    if (!isDelivery) return null;

    if (waitingDecision) {
      return (
        <View style={styles.box}>
          <Text size={16} fontWeight={600} color={colors.neutro_00}>
            Ninguém atendeu no endereço de entrega
          </Text>
          <Text size={14} color={colors.neutro_00}>
            O que o motorista deve fazer? Se você não responder em 5 minutos, o
            pacote volta para você.
          </Text>

          {isSending ? (
            <ActivityIndicator size={22} color={colors.neutro_00} />
          ) : (
            <>
              <Pressable
                onPress={() => sendDecision('deixarComTerceiro')}
                style={styles.button}
              >
                <Text size={15} fontWeight={600} color={colors.neutro_00}>
                  Deixar com vizinho ou portaria
                </Text>
              </Pressable>

              <Pressable onPress={askReturn} style={styles.buttonOutline}>
                <Text size={15} fontWeight={600} color={colors.neutro_00}>
                  {`Devolver para mim (${formatCurrency(trip?.totalValue || 0)})`}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      );
    }

    if (deliveryStage === 'destinatarioAusente' && absentDecision === 'deixarComTerceiro') {
      return (
        <View style={styles.box}>
          <Text size={14} color={colors.neutro_00}>
            Você autorizou deixar o pacote com um vizinho ou na portaria. O
            motorista vai registrar o nome de quem recebeu e tirar uma foto.
          </Text>
        </View>
      );
    }

    if (deliveryStage === 'devolvendo' && trip?.returnCode) {
      return (
        <View style={styles.box}>
          <Text size={14} color={colors.neutro_00}>
            O pacote está voltando para você. Quando o motorista chegar,
            informe este código de devolução:
          </Text>
          <Text
            size={32}
            fontWeight={700}
            color={colors.neutro_00}
            style={{ textAlign: 'center', letterSpacing: 8 }}
          >
            {String(trip.returnCode)}
          </Text>
          <Text size={13} color={colors.neutro_00}>
            {`A volta custa ${formatCurrency(trip?.totalValue || 0)}. O valor fica pendente na sua conta e precisa ser pago antes do próximo pedido.`}
          </Text>
        </View>
      );
    }

    if (deliveryStage === 'destinatarioAusente' || deliveryStage === 'devolvendo') {
      return (
        <View style={styles.box}>
          <Text size={14} color={colors.neutro_00}>
            O pacote vai voltar para você. O código de devolução aparece aqui
            quando o motorista iniciar a volta.
          </Text>
        </View>
      );
    }

    return (
      <Text size={14} color={colors.neutro_00}>
        {`Entrega para ${trip?.recipientName || ''} • código de entrega: ${String(trip?.recipientPhone || '').slice(-4)}`}
      </Text>
    );
  };

  return (
    <GlobalContainer
      alignItems="flex-start"
      gap={15}
      containerStyle={{ backgroundColor: colors.secondary_100 }}
      withoutPaddingTop
    >
      <View style={[styles.header, { paddingTop: top + 20 }]}>
        <View style={styles.infoWrapper}>
          <View style={styles.row}>
            <ActivityIndicator size={22} color={colors.neutro_00} />

            <Text size={16} color={colors.neutro_00}>
              {headerText}
            </Text>
          </View>

          <Text
            size={16}
            fontWeight={600}
            color={colors.neutro_00}
            style={{ textAlign: 'center' }}
          >
            {isDelivery ? 'Pacote coletado' : 'Corrida iniciada'}
          </Text>

          <Text color={colors.neutro_00}>
            Chegada em:{' '}
            <Counter
              fontSize={14}
              date={ride?.destinationArrivalAt}
              type="regressivo"
            />
          </Text>
        </View>
      </View>

      <View style={styles.contentWrapper}>
        <Text size={16} color={colors.neutro_00}>
          Informações da viagem
        </Text>

        {renderDeliveryBox()}

        <DriverCard vehicle={ride?.vehicle} driver={ride?.driver} />

        <GroupText
          title1="Saída"
          title2="Embarque"
          text1={ride?.locals?.[0]?.addressString || ''}
          text2={
            ride?.arrivalOriginAt ? format(ride.arrivalOriginAt, 'HH:mm') : ''
          }
          iconLeft="PinIcon"
        />

        <GroupText
          title1="Destino"
          title2="Desembarque"
          text1={ride?.locals?.[1]?.addressString || ''}
          text2={
            ride?.destinationArrivalAt
              ? format(ride.destinationArrivalAt, 'HH:mm')
              : ''
          }
          iconLeft="FlagIcon"
        />

        <GroupText
          title1="Tempo de percurso"
          title2="Km"
          text1={ride?.routeTime || ''}
          text2={ride?.distance || ''}
        />

        <Divider />

        <GroupText
          title1={isDelivery ? 'Valor da entrega' : 'Valor da corrida'}
          title2="Forma de pagamento"
          text1={formatCurrency(ride?.totalValue || 0)}
          text2={formatPaymentMethod(ride?.paymentMethod || '')}
          color={colors.neutro_00}
        />

        <Divider />

        <Pressable
          onPress={() =>
            router.push({
              pathname: '/(main)/Home/Support',
              params: { id: ride?.id },
            })
          }
          style={styles.support}
        >
          <Text size={16} fontWeight={600} color={colors.neutro_00}>
            Precisa de ajuda?
          </Text>
          <IconComponent name="ChatIcon" />
        </Pressable>
      </View>
    </GlobalContainer>
  );
};

const styles = StyleSheet.create({
  header: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 22,
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
    backgroundColor: colors.primary_100,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lineHandler: {
    width: 85,
    height: 6,
    alignSelf: 'center',
    marginVertical: 15,
    borderRadius: 20,
    backgroundColor: '#d2d6db',
  },
  contentWrapper: {
    width: '100%',
    paddingHorizontal: 16,
    gap: 15,
  },
  infoWrapper: {
    alignItems: 'center',
    gap: 5,
  },
  box: {
    width: '100%',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary_100,
  },
  button: {
    width: '100%',
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: colors.primary_100,
  },
  buttonOutline: {
    width: '100%',
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.neutro_00,
  },
  support: {
    flexDirection: 'row',
    width: '100%',
    height: 42,
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.error_40,
    backgroundColor: colors.error_60,
  },
});

export default InProgress;
