import { router as debtRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useForm, useWatch } from 'react-hook-form';
import { router, useLocalSearchParams } from 'expo-router';
import { yupResolver } from '@hookform/resolvers/yup';

import Text from '@/components/Text/Text';
import { Button } from '@/components/Button/Button';
import {
  ButtonPaymentMethod,
  ButtonWoman,
  CardVehicle,
  MethodCreditCard,
  MethodPix,
} from '@/components/screen';
import BackButton from '@/components/BackButton/BackButton';
import { GlobalContainer } from '@/components/Container/Container';
import GoogleMapsInput from '@/components/GoogleMapsInput/GoogleMapsInput';

import { useRide } from '@/context/useRide';

import { colors } from '@/global/theme';
import { width } from '@/global/constants';

import { useAuth } from '@/hooks/useAuth';
import { useModal } from '@/hooks/useModal';
import { useLocationForm } from '@/hooks/useLocationForm';

import { IPayment } from '@/interfaces/payment';
import { ITripSelect } from '@/interfaces/tripSelect';
import { IGeolocation } from '@/interfaces/geolocation';

import { api } from '@/services/api';
import { logRideAttemptEvent } from '@/services/rideAttemptEvents.service';
import { useCategoriesPrices } from '@/services/Home/vehicles.service';

import { handleError } from '@/utils/handleError';

import { RideForm, RideSchema } from '@/validation/Ride.validation';

const SearchPlaces = () => {
  const params = useLocalSearchParams<{
    origin: string;
    destination: string;
    isWoman: string;
  }>();

  const { user } = useAuth();

  const { setModal } = useModal();

  const { ride, handleFindRide } = useRide();

  const { control, handleSubmit, setValue } = useForm<RideForm>({
    resolver: yupResolver(RideSchema as any),
    defaultValues: {
      vehicleId: '1',
      isWoman: false,
    },
  });

  const { origin, destination, isWoman } = useWatch({
    control,
  });

  const { currentLocation } = useLocationForm({
    setValue,
    fieldName: 'origin',
    shouldDirty: false,
  });

  const [pixCode, setPixCode] = useState('');
  const [method, setMethod] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isPaymentLoading, setIsPaymentLoading] = useState(false);
  const [originAddress, setOriginAddress] = useState<string>('');
  const [destinationAddress, setDestinationAddress] = useState<string>('');

  // Entregas (dez/2026)
  const [serviceType, setServiceType] = useState<'ride' | 'delivery'>('ride');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [deliveryDescription, setDeliveryDescription] = useState('');
  const isDelivery = serviceType === 'delivery';
  const recipientPhoneDigits = recipientPhone.replace(/\D/g, '').slice(0, 11);

  const formatPhone = (value: string) => {
    const d = value.replace(/\D/g, '').slice(0, 11);
    if (d.length <= 2) return d;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  };

  const validateDelivery = () => {
    if (!isDelivery) return true;
    if (recipientName.trim().length < 2) {
      Alert.alert('Entrega', 'Informe o nome de quem vai receber.');
      return false;
    }
    if (recipientPhoneDigits.length < 10) {
      Alert.alert('Entrega', 'Informe o telefone de quem vai receber, com DDD.');
      return false;
    }
    if (deliveryDescription.trim().length < 3) {
      Alert.alert('Entrega', 'Descreva o que vai ser entregue.');
      return false;
    }
    return true;
  };

  const deliveryPayload = isDelivery
    ? {
        deliveryType: 'delivery',
        recipientName: recipientName.trim(),
        recipientPhone: recipientPhoneDigits,
        description: deliveryDescription.trim(),
      }
    : {};

  const { data: categories, error: pricesError } = useCategoriesPrices(
    originAddress,
    destinationAddress,
  );

  const pricesErrorMsg = String((pricesError as any)?.response?.data?.error?.message || '');
  const isOutOfArea = pricesErrorMsg.includes('não atendemos');

  useEffect(() => {
    if (isOutOfArea) {
      logRideAttemptEvent({
        eventType: 'out_of_area' as any,
        failReason: pricesErrorMsg.slice(0, 200),
      });
    }
  }, [isOutOfArea, originAddress, destinationAddress]);

  const card =
    user?.passenger?.cards?.find(item => item?.isMain) ||
    user?.passenger?.cards?.[0];

  const isAwaitingPayment = String(ride?.status) === 'aguardandoPagamento';

  const disableButton = isOutOfArea ||
    !originAddress ||
    !destinationAddress ||
    isLoading ||
    isAwaitingPayment;
   

  useEffect(() => {
    logRideAttemptEvent({ eventType: 'screen_opened' });
    if (params.destination) {
      setDestinationAddress(params.destination);
      setValue('destination', params.destination);
      logRideAttemptEvent({ eventType: 'destination_set' });
    }
    if (params.origin) {
      setOriginAddress(params.origin);
      setValue('origin', params.origin);
      setMethod('creditCard');
    }
    if (params.isWoman) {
      const isWomanParam = params.isWoman === 'true';
      setValue('isWoman', isWomanParam);
    }
  }, [params.destination, params.origin, params.isWoman]);

  useEffect(() => {
    if (currentLocation) {
      setOriginAddress(currentLocation);
    }
  }, [currentLocation]);

  const onSubmit = async () => {
    if (!validateDelivery()) return;
    setIsLoading(true);
    try {
        const { data } = await api.get<IGeolocation>('/getGeocodeAddress', {
          params: {
            addressOrigin: origin,
            addressDestination: destination,
          },
        });

        await api.post<ITripSelect>('/selectTrip', {
          origin: data?.origin,
          destination: data?.destination,
          subcategoryId: 1,
          categoryId: 1,
          onlyWoman: isWoman,
          ...deliveryPayload,
        });

        logRideAttemptEvent({
          eventType: 'ride_requested',
          originLat: data?.origin?.latitude,
          originLng: data?.origin?.longitude,
          destLat: data?.destination?.latitude,
          destLng: data?.destination?.longitude,
        });

      handleFindRide();      

    } catch (err: any) {
      const errMsg = String(err?.response?.data?.error?.message || err?.message || '');
      const outOfArea = errMsg.includes('não atendemos');
      if (errMsg.includes('devolução de entrega pendente')) {
        setIsLoading(false);
        debtRouter.push('/(main)/Home/ReturnDebt' as any);
        return;
      }
      logRideAttemptEvent({
        eventType: (outOfArea ? 'out_of_area' : 'app_error') as any,
        failReason: errMsg ? errMsg.slice(0, 200) : 'onSubmit_error',
      });
      handleError(err);
    }
    setIsLoading(false);
  };

  const generatePix = async () => {
    try {
      if (!origin || !destination) {
        throw new Error('Endereço de origem e destino são obrigatórios.');
      }
      const { data } = await api.get<IGeolocation>('/getGeocodeAddress', {
        params: {
          addressOrigin: origin,
          addressDestination: destination,
        },
      });

      await api.post<ITripSelect>('/selectTrip', {
        origin: data?.origin,
        destination: data?.destination,
        subcategoryId: 1,
        categoryId: 1,
        onlyWoman: isWoman,
      });

      logRideAttemptEvent({
        eventType: 'ride_requested',
        originLat: data?.origin?.latitude,
        originLng: data?.origin?.longitude,
        destLat: data?.destination?.latitude,
        destLng: data?.destination?.longitude,
        metadata: { paymentMethod: 'pix' },
      });

      handleFindRide();
 

//      const { data: paymentResponse } = await api.post<IPayment>(
//        '/confirmTrip',
//        {
//          paymentMethod: 2,
//          portion: '1',
//        },
//      );
//
//      setPixCode(paymentResponse?.paymentCode);
    } catch (err) {
      handleError(err);
    }
  };

  const handleConfirmPayment = async (paymentMethod: 1 | 2) => {
    setIsPaymentLoading(true);
    try {
      const { data: paymentResponse } = await api.post<IPayment>('/confirmTrip', {
        paymentMethod,
        portion: '1',
        ...(paymentMethod === 1 && card?.id ? { card: { id: card.id } } : {}),
      });

      if (paymentMethod === 2 && paymentResponse?.paymentCode) {
        setPixCode(paymentResponse.paymentCode);
      }

      await handleFindRide(false);
    } catch (err) {
      handleError(err);
    }
    setIsPaymentLoading(false);
  };

  const handleCancelAwaitingPaymentRide = async () => {
    try {
      await api.put('/cancelTrip', {
        id: ride?.id,
        reason: 'Cancelado pelo passageiro antes do pagamento',
      });

      await handleFindRide(false);
      router.back();
    } catch (err) {
      handleError(err);
    }
  };

  return (
    <GlobalContainer alignItems="flex-start" gap={15} withoutPaddingTop>
      <View style={styles.header}>
        <BackButton
          title="Para onde vamos hoje?"
          size={20}
          color={colors.secondary_20}
        />

        <GoogleMapsInput
          key={currentLocation}
          name="origin"
          control={control}
          iconLeft="PinIcon"
          placeholder={isDelivery ? 'Onde buscar o pacote' : 'Insira o local de partida'}
          iconColor={colors.primary_100}
          defaultValue={params.origin || currentLocation}
          containerStyle={styles.input}
          style={{ color: colors.secondary_10 }}
          onPlaceSelect={address =>
            setOriginAddress(address?.description || '')
          }
        />

        <GoogleMapsInput
          name="destination"
          control={control}
          iconLeft="FlagIcon"
          placeholder={isDelivery ? 'Para onde levar o pacote' : 'Insira o destino/CEP'}
          defaultValue={params.destination || ''}
          iconColor={colors.primary_100}
          containerStyle={styles.input}
          style={{ color: colors.secondary_10 }}
          marginTop={-12}
          onPlaceSelect={address =>
            setDestinationAddress(address?.description || '')
          }
        />

        {isAwaitingPayment && (
          <View style={styles.awaitingPaymentWrapper}>
            <Text size={16} fontWeight={600} color={colors.neutro_00}>
              Escolher a forma de pagamento
            </Text>

            <Button
              onPress={() => handleConfirmPayment(1)}
              isLoading={isPaymentLoading}
              disabled={isPaymentLoading}
            >
              Cartão de Crédito
            </Button>

            <Button
              onPress={() => handleConfirmPayment(2)}
              isLoading={isPaymentLoading}
              disabled={isPaymentLoading}
            >
              PIX
            </Button>

            <Button
              onPress={handleCancelAwaitingPaymentRide}
              disabled={isPaymentLoading}
            >
              Cancelar corrida
            </Button>
          </View>
        )}
      </View>

      <View style={styles.content}>
        <Text size={20} fontWeight={600} color={colors.secondary_80}>
          Escolha como prosseguir
        </Text>

        <View style={styles.serviceSwitch}>
          {(['ride', 'delivery'] as const).map(type => (
            <Pressable
              key={type}
              onPress={() => setServiceType(type)}
              style={[styles.serviceOption, serviceType === type && styles.serviceOptionActive]}
            >
              <Text
                size={15}
                fontWeight={600}
                color={serviceType === type ? colors.neutro_00 : colors.secondary_80}
              >
                {type === 'ride' ? 'Corrida' : 'Entrega'}
              </Text>
            </Pressable>
          ))}
        </View>

        {isDelivery && (
          <View style={styles.deliveryBox}>
            <TextInput
              value={recipientName}
              onChangeText={setRecipientName}
              placeholder="Nome de quem vai receber"
              placeholderTextColor="#9AA0A6"
              style={styles.deliveryInput}
              maxLength={60}
            />
            <TextInput
              value={recipientPhone}
              onChangeText={v => setRecipientPhone(formatPhone(v))}
              placeholder="Telefone de quem vai receber (com DDD)"
              placeholderTextColor="#9AA0A6"
              keyboardType="phone-pad"
              style={styles.deliveryInput}
            />
            <TextInput
              value={deliveryDescription}
              onChangeText={setDeliveryDescription}
              placeholder="O que vai ser entregue? Ex.: envelope com documentos"
              placeholderTextColor="#9AA0A6"
              style={styles.deliveryInput}
              maxLength={120}
            />
            <Text size={13} color={colors.secondary_80}>
              O código de entrega são os 4 últimos dígitos do telefone de quem recebe. Avise o destinatário.
            </Text>
          </View>
        )}

        {user?.passenger?.gender === 'feminino' && (
          <ButtonWoman name="isWoman" control={control} />
        )}

        {categories?.map(cat => (
          <View key={cat.id}>
            {cat.subcategories?.map(item => (
              <CardVehicle
                key={item.id}
                vehicle={item}
                onPress={() => setValue('vehicleId', String(item.id))}
              />
            ))}
          </View>
        ))}

        {isOutOfArea && (
          <Text size={16} fontWeight={500} color={colors.secondary_80}>
            Ainda não atendemos essa região. No momento atendemos o ABC (Santo André,
            São Bernardo do Campo, São Caetano do Sul e Mauá) e Boituva, Cerquilho
            e Tietê.
          </Text>
        )}

        <View style={styles.divider} />
        <Button
          key={`confirm-${method}`}
          onPress={handleSubmit(onSubmit)}
          isLoading={isLoading}
          style={{ ...styles.button, opacity: !disableButton ? 1 : 0.7 }}
          disabled={disableButton}
        >
          {isDelivery ? 'Solicitar entrega' : 'Solicitar motorista'}
        </Button>
      </View>
    </GlobalContainer>
  );
};

const styles = StyleSheet.create({
  header: {
    width: '100%',
    minHeight: 225,
    alignItems: 'flex-start',
    padding: 20,
    paddingBottom: 16,
    gap: 16,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    backgroundColor: colors.secondary_100,
  },
  input: {
    borderRadius: 50,
    backgroundColor: colors.secondary_80,
    borderWidth: 0,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    marginBottom: 20,
    paddingHorizontal: 20,
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  textWrapper: {
    width: '100%',
  },
  paymentWrapper: {
    width: '100%',
    marginBottom: 20,
  },
  awaitingPaymentWrapper: {
    width: '100%',
    gap: 10,
    marginTop: 4,
  },
  serviceSwitch: {
    flexDirection: 'row',
    width: '100%',
    padding: 4,
    gap: 4,
    borderRadius: 50,
    backgroundColor: colors.secondary_20,
  },
  serviceOption: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 50,
  },
  serviceOptionActive: {
    backgroundColor: colors.primary_100,
  },
  deliveryBox: {
    width: '100%',
    gap: 10,
  },
  deliveryInput: {
    width: '100%',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: colors.secondary_20,
    fontSize: 15,
    color: colors.secondary_100,
  },
  button: {
    marginTop: 'auto',
    marginBottom: 60,
  },
  divider: {
    width,
    height: 8,
    alignSelf: 'center',
    backgroundColor: colors.secondary_20,
  },
});

export default SearchPlaces;
